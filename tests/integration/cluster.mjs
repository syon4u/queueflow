import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}
const migrations = new URL('../../supabase/migrations/', import.meta.url);
const readMigration = name => readFile(new URL(name, migrations), 'utf8');
const execute = promisify(execFile);
async function archiveDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function withCluster(run, verifyRestore) {
  const dir = await mkdtemp(path.join(tmpdir(), 'queueflow-pg-'));
  const port = await freePort();
  const password = randomBytes(32).toString('hex');
  const options = {
    databaseDir: path.join(dir, 'db'), user: 'postgres', password, port,
    persistent: true, autoRehydrateSymlinks: true,
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories='],
    onLog(line) { if (!started && line.includes('FATAL:')) console.error(line); },
  };
  let cluster = new EmbeddedPostgres(options);
  let pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres' });
  pool.on('error', error => {
    if (!pool.ending) throw new Error(error.message);
  });
  let started = false;
  try {
    await cluster.initialise();
    await cluster.start();
    started = true;
    await pool.query(await readFile(new URL('./fixture.sql', import.meta.url), 'utf8'));
    const policies = await readMigration('20260331190904_23974c78-757f-4ead-ae11-bcfa4fa74c54.sql');
    const tables = / ON public\.(appointments|customers|services|locations|capacity_settings|staff_actions|staff_notification_queue) /;
    await pool.query(policies.split('\n').filter(line => line.startsWith('CREATE POLICY') && tables.test(line)).join('\n'));
    for (const name of [
      '20260906190000_public_queue_rpcs.sql', '20260906191000_queue_window_and_stale_cleanup.sql',
      '20260906192000_fix_location_capacity_trigger.sql', '20260906193000_public_signage_board.sql',
      '20260906195000_staff_actions_grants.sql', '20261129143558_atomic_queue_operations.sql',
      '20261129170309_queue_refresh_signals.sql', '20261129170813_customer_signup_default.sql',
      '20261129173725_verified_sms_commands.sql', '20261129175520_current_account_roles.sql',
      '20261129182033_staff_self_availability.sql',
    ]) await pool.query(await readMigration(name));
    await pool.query(`CREATE TRIGGER appointment_capacity AFTER INSERT OR UPDATE OR DELETE ON appointments
      FOR EACH ROW EXECUTE FUNCTION public.update_location_capacity()`);
    await pool.query('CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user()');
    const ids = Object.fromEntries(['site', 'long', 'short', 'staff', 'other'].map(k => [k, randomUUID()]));
    await pool.query("INSERT INTO locations VALUES ($1,'Synthetic Office','Test Lane','open',3,1,0)", [ids.site]);
    await pool.query(`INSERT INTO services(id,name,location_id,duration,max_appointments_per_slot)
      VALUES ($1,'Long Review',$3,37,2), ($2,'Short Visit',$3,8,1)`, [ids.long, ids.short, ids.site]);
    for (const id of [ids.staff, ids.other]) {
      await pool.query("INSERT INTO profiles VALUES ($1,'available')", [id]);
      await pool.query("INSERT INTO user_roles VALUES ($1,'staff')", [id]);
    }
    const apiPassword = randomBytes(32).toString('hex');
    await pool.query(`ALTER ROLE authenticator PASSWORD '${apiPassword}'`);
    const evidence = await run({ pool, ids, apiUri: `postgres://authenticator:${apiPassword}@127.0.0.1:${port}/postgres` });
    if (verifyRestore) {
      await pool.end();
      await cluster.stop();
      started = false;
      const archive = path.join(dir, 'synthetic-pg17.tar');
      await execute('tar', ['-cf', archive, '-C', options.databaseDir, '.']);
      const digest = await archiveDigest(archive);
      const restoreDir = path.join(dir, 'restored');
      await mkdir(restoreDir, { mode: 0o700 });
      await execute('tar', ['-xpf', archive, '-C', restoreDir]);
      if (await archiveDigest(archive) !== digest) throw Error('Backup changed during restore');
      const restoredPort = await freePort();
      cluster = new EmbeddedPostgres({ ...options, port: restoredPort, databaseDir: restoreDir });
      await cluster.start();
      started = true;
      pool = new pg.Pool({ host: '127.0.0.1', port: restoredPort, user: 'postgres', password, database: 'postgres' });
      const directory = await pool.query('SHOW data_directory');
      if (directory.rows[0].data_directory !== restoreDir) throw Error('Unexpected restore target');
      await verifyRestore(pool, ids, evidence);
    }
  } finally {
    if (!pool.ending) await pool.end();
    if (started) await cluster.stop();
    await rm(dir, { recursive: true, force: true });
  }
}
