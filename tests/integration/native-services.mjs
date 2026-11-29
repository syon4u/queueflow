import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, readlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { freePort } from './cluster.mjs';

const loopback = '127.0.0.1';
const tools = () => resolve(process.env.QUEUEFLOW_NATIVE_TOOLS);
const key = n => randomBytes(n).toString('hex');

function service(bin, args, env, cwd) {
  const child = spawn(bin, args, { env, cwd, stdio:['ignore','pipe','pipe'] });
  let error, ready = false;
  const finished = new Promise(done => {
    child.once('error', e => { error = e.code; });
    child.once('close', done);
  });
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
    const line = chunk.toString();
    if (line.includes('QUEUEFLOW_REALTIME_READY')) ready = true;
    // Raw release logs may contain synthetic JWTs, connection strings or mail links.
    const diagnostic = line.match(/SQLSTATE [0-9A-Z]{5}|(?:schema|relation|role|column|function|type|extension) "[a-z0-9_.]+" (?:does not exist|already exists)|\*\* \([A-Za-z.]+\)|(?:error|exception) loading NIF/i);
    if (diagnostic) error = diagnostic[0];
  });
  return {
    pid:child.pid,
    check() {
      if (!child.pid || child.exitCode !== null || child.signalCode) throw Error('Local ' + bin.split('/').at(-1) + ' failed (' + (error ?? child.exitCode) + ')');
      return ready;
    },
    async stop() {
      if (!child.pid || child.exitCode !== null || child.signalCode) return;
      child.kill('SIGTERM');
      const limit = setTimeout(() => child.kill('SIGKILL'), 4000);
      try { await finished; } finally { clearTimeout(limit); }
    },
  };
}

async function verifyListeners(services) {
  const sockets = new Set();
  for (const {pid} of services) {
    const dir = '/proc/'+pid+'/fd';
    for (const fd of await readdir(dir)) {
      const link=await readlink(join(dir,fd)).catch(()=>null);
      const id=link?.match(/^socket:\[(\d+)\]$/)?.[1];
      if (id) sockets.add(id);
    }
  }
  let count=0;
  for (const file of ['/proc/net/tcp','/proc/net/tcp6']) {
    for (const line of (await readFile(file,'utf8')).trim().split('\n').slice(1)) {
      const fields=line.trim().split(/\s+/);
      if (fields[3]!=='0A' || !sockets.has(fields[9])) continue;
      const address=fields[1].split(':')[0];
      assert.ok(['0100007F','00000000000000000000000001000000'].includes(address), 'Unexpected non-loopback native listener');
      count++;
    }
  }
  assert.ok(count>=5,'Expected native HTTP, SMTP, RPC and distribution listeners');
  console.log('PASS all',count,'native service listeners bound to loopback');
}

export async function startNativeServices({ pool, secret }) {
  assert.equal(process.env.QUEUEFLOW_TEST_PG_MAJOR, '15');
  assert.equal(pool.options.host, loopback);
  const dir = await mkdtemp(join(tmpdir(), 'queueflow-native-'));
  const services = [];
  const base = {PATH:'/usr/bin:/bin', HOME:dir, TMPDIR:dir, LANG:'C.UTF-8'};
  const start = (bin,args,env) => {
    const process = service(bin,args,{...base,...env},dir);
    services.push(process);
    return process;
  };
  const close = async () => {
    for (const child of services.reverse()) await child.stop();
    await rm(dir, {recursive:true,force:true});
  };
  try {
    const version = (await pool.query('SHOW server_version_num')).rows[0].server_version_num;
    assert.equal(Number(version), 150008);
    const pgLib = join(tools(), 'plugin/usr/lib/postgresql/15/lib');
    const config = await pool.query("SELECT format('ALTER DATABASE postgres SET dynamic_library_path = %L', $1::text) AS sql", ['$libdir:'+pgLib]);
    await pool.query(config.rows[0].sql);
    await pool.query(`CREATE ROLE supabase_admin NOLOGIN; CREATE ROLE dashboard_user NOLOGIN;
      CREATE SCHEMA _realtime; CREATE SCHEMA extensions;
      CREATE ROLE supabase_realtime_admin NOLOGIN NOINHERIT NOREPLICATION;
      CREATE SCHEMA realtime AUTHORIZATION supabase_realtime_admin;
      ALTER ROLE supabase_realtime_admin SET search_path = public, extensions, realtime;
      GRANT CREATE ON DATABASE postgres TO supabase_realtime_admin;
      GRANT SET ON PARAMETER log_min_messages TO supabase_realtime_admin;
      GRANT anon, authenticated, service_role TO supabase_realtime_admin;
      GRANT CREATE, USAGE ON SCHEMA public, _realtime TO supabase_realtime_admin;
      GRANT USAGE ON SCHEMA extensions, auth TO supabase_realtime_admin;
      GRANT USAGE ON SCHEMA realtime TO postgres, anon, authenticated, service_role`);
    const port = await freePort(), epmd = await freePort(), rpc = await freePort();
    const smtp = await freePort(), inbox = await freePort();
    const mail = start(join(tools(),'mailpit'), ['--listen',loopback+':'+inbox,'--smtp',loopback+':'+smtp,
      '--disable-version-check','--database',join(dir,'capture.db')], {});
    const inboxUrl = 'http://'+loopback+':'+inbox;
    const env = {
      ERL_EPMD_PORT:String(epmd), ERL_EPMD_ADDRESS:loopback,
      ERL_AFLAGS:'-start_epmd false +S 2:2 +SDcpu 1 +SDio 1 -kernel inet_dist_use_interface {127,0,0,1}',
      RELEASE_COOKIE:key(32), RELEASE_TMP:dir, LOG_LEVEL:'info',
      DB_HOST:loopback, DB_PORT:String(pool.options.port), DB_NAME:'postgres', DB_USER:'postgres',
      DB_PASSWORD:pool.options.password, DB_AFTER_CONNECT_QUERY:'SET search_path TO _realtime',
      DB_ENC_KEY:key(8), SECRET_KEY_BASE:key(64), API_JWT_SECRET:secret, METRICS_JWT_SECRET:secret,
      DB_IP_VERSION:'ipv4', REALTIME_IP_VERSION:'ipv4', ECTO_IPV6:'false', PORT:String(port),
      APP_NAME:'realtime', REGION:'us-east-1', CLUSTER_STRATEGIES:'', GEN_RPC_SOCKET_IP:loopback,
      GEN_RPC_TCP_SERVER_PORT:String(rpc), GEN_RPC_TCP_CLIENT_PORT:String(rpc),
    };
    const app = join(tools(),'app');
    const names = start(join(app,'erts-16.4.0.4/bin/epmd'), ['-address',loopback,'-port',String(epmd)], env);
    // Bootstrap the upstream release and its self-host tenant with the same
    // migrations and seed as its entrypoint. Bind Phoenix before it starts.
    const boot = `
      Application.load(:realtime)
      config = Application.fetch_env!(:realtime, RealtimeWeb.Endpoint)
      config = put_in(config, [:http, :ip], {127, 0, 0, 1})
      Application.put_env(:realtime, RealtimeWeb.Endpoint, config, persistent: true)
      {:ok, _} = Node.start(:"realtime@127.0.0.1", :longnames)
      Node.set_cookie(System.fetch_env!("RELEASE_COOKIE") |> String.to_atom())
      Realtime.Release.migrate()
      Realtime.Release.seeds(Realtime.Repo)
      IO.puts("QUEUEFLOW_REALTIME_READY")
      Process.sleep(:infinity)
    `;
    const realtime = start(join(app,'bin/realtime'), ['eval',boot], env);
    let ready = false;
    for (let i=0; i<350; i++) {
      names.check(); mail.check();
      if (realtime.check()) { ready=true; break; }
      await delay(100);
    }
    assert.ok(ready,'Native Realtime startup timed out');
    await verifyListeners(services);
    const {rows:[tenant]} = await pool.query("SELECT migrations_ran FROM _realtime.tenants WHERE external_id='realtime-dev'");
    assert.ok(tenant?.migrations_ran > 0, 'Upstream tenant migrations failed');
    assert.ok((await fetch(inboxUrl+'/api/v1/messages')).ok);
    return {smtp, inboxUrl, url:'http://'+loopback+':'+port, close};
  } catch (error) { await close(); throw error; }
}
