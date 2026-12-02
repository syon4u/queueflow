import Embedded17 from 'embedded-postgres';
import Embedded15 from 'embedded-postgres-15';
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, mkdir, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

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

export async function withCluster(run, verifyRestore, advanceToPoint) {
  const major = process.env.QUEUEFLOW_TEST_PG_MAJOR ?? '17';
  if (!['15','17'].includes(major)) throw Error('Unsupported local PostgreSQL major');
  const EmbeddedPostgres = major === '15' ? Embedded15 : Embedded17;
  const dir = await mkdtemp(path.join(tmpdir(), 'queueflow-pg-'));
  const port = await freePort();
  const password = randomBytes(32).toString('hex');
  const options = {
    databaseDir: path.join(dir, 'db'), user: 'postgres', password, port,
    persistent: true, autoRehydrateSymlinks: true,
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=', '-c', 'timezone=UTC', '-c', 'wal_level=logical'],
    onLog(line) { if (!started && line.includes('FATAL:')) console.error(line); },
  };
  if (advanceToPoint) {
    await mkdir(path.join(dir, 'wal'), {mode:0o700});
    options.postgresFlags.push('-c', 'archive_mode=on', '-c',
      'archive_command=test -f "../wal/%f" || (cp "%p" "../wal/%f.tmp" && mv "../wal/%f.tmp" "../wal/%f")');
  }
  let idleFailure;
  function openPool(port) {
    const connections = new pg.Pool({ host:'127.0.0.1', port, user:'postgres', password, database:'postgres' });
    // pg-pool resolves end() once it has detached its clients. Their sockets can
    // still receive the final server shutdown while the pool is ending.
    connections.on('error', error => { if (!connections.ending) idleFailure ??= error; });
    return connections;
  }
  let cluster = new EmbeddedPostgres(options);
  let pool = openPool(port);
  let started = false;
  try {
    await cluster.initialise();
    await cluster.start();
    started = true;
    const settings = (await pool.query("SELECT current_setting('server_version_num')::int AS version, current_setting('TimeZone') AS zone")).rows[0];
    if (Math.floor(settings.version / 10000) !== Number(major) || !['UTC','Etc/UTC'].includes(settings.zone)) throw Error('Unexpected database version or timezone');
    console.log('Disposable PostgreSQL', settings.version, settings.zone);
    await pool.query(await readFile(new URL('./fixture.sql', import.meta.url), 'utf8'));
    const policies = await readMigration('20260331190904_23974c78-757f-4ead-ae11-bcfa4fa74c54.sql');
    const tables = / ON public\.(appointments|customers|services|locations|capacity_settings|staff_actions|staff_notification_queue|appointment_history|appointment_reminders|queue_positions|customer_surveys|voice_notifications|notification_logs|customer_notes|customer_communications|capacity_waitlist|capacity_events) /;
    await pool.query(policies.split('\n').filter(line => line.startsWith('CREATE POLICY') && tables.test(line)).join('\n'));
    for (const name of [
      '20260906190000_public_queue_rpcs.sql', '20260906191000_queue_window_and_stale_cleanup.sql',
      '20260906192000_fix_location_capacity_trigger.sql', '20260906193000_public_signage_board.sql',
      '20260906195000_staff_actions_grants.sql', '20261129143558_atomic_queue_operations.sql',
      '20261129170309_queue_refresh_signals.sql', '20261129170813_customer_signup_default.sql',
      '20261129173725_verified_sms_commands.sql', '20261129175520_current_account_roles.sql',
      '20261129182033_staff_self_availability.sql', '20261129183953_scoped_performance_report.sql',
      '20261129185945_manager_report_scope.sql', '20261129192207_staff_appointment_commands.sql',
      '20261129194318_global_service_queue_revisions.sql', '20261129201432_queue_revision_token.sql',
      '20261129214211_default_off_shift.sql', '20261129223130_scheduled_kiosk_arrival.sql',
      '20261130032918_explicit_staff_offices_and_handoff.sql',
      '20261130173202_company_office_calendars.sql', '20261201173101_report_elapsed_visit_duration.sql',
      '20261202203259_office_service_translations.sql',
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
      await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)',[id,ids.site]);
    }
    const apiPassword = randomBytes(32).toString('hex');
    await pool.query(`ALTER ROLE authenticator PASSWORD '${apiPassword}'`);
    let evidence = await run({ pool, ids, apiUri: `postgres://authenticator:${apiPassword}@127.0.0.1:${port}/postgres` });
    if (verifyRestore) {
      await pool.end();
      await cluster.stop();
      started = false;
      const archive = path.join(dir, 'synthetic-pg' + major + '.tar');
      await execute('tar', ['-cf', archive, '-C', options.databaseDir, '.']);
      const digest = await archiveDigest(archive);
      if (advanceToPoint) {
        // Restart the original cold snapshot and archive work committed after it.
        await cluster.start();
        started = true;
        pool = openPool(port);
        const markPoint = () => pool.query("SELECT pg_create_restore_point('queueflow_receipt')");
        evidence = await advanceToPoint(pool, ids, markPoint);
        const { rows: [{ segment }] } = await pool.query('SELECT pg_walfile_name(pg_current_wal_lsn()) AS segment');
        await pool.query('SELECT pg_switch_wal()');
        const archived = path.join(dir, 'wal', segment);
        for (let attempt = 0; attempt < 200; attempt++) {
          if (await stat(archived).then(file => file.isFile(), () => false)) break;
          await delay(100);
        }
        if (!(await stat(archived)).size) throw Error('WAL segment missing from local archive');
        await pool.end();
        await cluster.stop();
        started = false;
      }

      const restoreStarted = Date.now();
      const restoreDir = path.join(dir, 'restored');
      await mkdir(restoreDir, { mode: 0o700 });
      if (await archiveDigest(archive) !== digest) throw Error('Backup digest mismatch');
      await execute('tar', ['-xpf', archive, '-C', restoreDir]);
      const restoredPort = await freePort();
      const flags = ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories=', '-c', 'timezone=UTC', '-c', 'wal_level=logical'];
      if (advanceToPoint) {
        await writeFile(path.join(restoreDir, 'recovery.signal'), '');
        flags.push('-c', 'restore_command=cp "../wal/%f" "%p"', '-c', 'recovery_target_name=queueflow_receipt',
          '-c', 'recovery_target_action=promote');
      }
      cluster = new EmbeddedPostgres({ ...options, port: restoredPort, databaseDir: restoreDir, postgresFlags: flags });
      await cluster.start();
      started = true;
      pool = openPool(restoredPort);
      if ((await pool.query('SELECT pg_is_in_recovery() AS recovering')).rows[0].recovering) {
        throw Error('Restored instance must accept writes before verification');
      }
      const directory = await pool.query('SHOW data_directory');
      if (directory.rows[0].data_directory !== restoreDir) throw Error('Unexpected restore target');
      await verifyRestore(pool, ids, evidence);
      console.log('PASS', advanceToPoint ? 'named-point WAL restore' : 'cold restore', Date.now() - restoreStarted + 'ms to verified write');
    }
  } finally {
    if (!pool.ending) await pool.end();
    if (started) await cluster.stop();
    await rm(dir, { recursive: true, force: true });
  }
  if (idleFailure) throw idleFailure;
}
