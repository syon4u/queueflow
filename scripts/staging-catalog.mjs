import { serviceReleaseDrift } from './service-release.mjs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const { ref: production } = createRequire(import.meta.url)('../src/integrations/supabase/production-project.json');
function stagingRef(project) {
  if (typeof project !== 'string' || project.length !== 20 || !/^[a-z0-9]{20}$/.test(project) || project === production) throw Error('A non-production staging project reference is required.');
  return project;
}

// No connection-string input. Construct the canonical direct DB host only after
// the independently supplied target and reference agree. No pooler or custom DNS alias.
export function connectionOptions(project, env) {
  stagingRef(project);
  if (env.QUEUEFLOW_TARGET !== 'staging' || env.QUEUEFLOW_STAGING_PROJECT_REF !== project) {
    throw Error('The expected staging target and project do not match.');
  }
  if (!env.QUEUEFLOW_STAGING_DB_USER || !env.QUEUEFLOW_STAGING_DB_PASSWORD) throw Error('Staging catalog reader credentials are required.');
  return {
    host: 'db.' + project + '.supabase.co', port: 5432, database: 'postgres',
    user: env.QUEUEFLOW_STAGING_DB_USER, password: env.QUEUEFLOW_STAGING_DB_PASSWORD,
    ssl: { rejectUnauthorized: true }, connectionTimeoutMillis: 8000,
    application_name: 'queueflow_catalog_reader',
    options: '-c default_transaction_read_only=on -c statement_timeout=15000 -c lock_timeout=2000 -c search_path=pg_catalog',
  };
}

const checks = ['revision_shape', 'revision_publication', 'revision_rls', 'revision_access', 'token_invoker', 'staff_action_access'];
const boundaryChecks = `WITH ids AS (
  SELECT to_regclass('public.queue_revisions') AS revisions,
    to_regprocedure('public.queue_revision_token(uuid)') AS token,
    to_regprocedure('public.staff_apply_appointment_action(uuid,text,text,timestamp with time zone)') AS action
)
SELECT coalesce((SELECT array_agg(attname::text || ':' || format_type(atttypid,atttypmod) ORDER BY attnum)
  FROM pg_attribute WHERE attrelid=revisions AND attnum>0 AND NOT attisdropped)
  = ARRAY['location_id:uuid','revision:bigint'],false) AS revision_shape,
  EXISTS (SELECT 1 FROM pg_publication_tables t JOIN pg_publication p ON p.pubname=t.pubname
  WHERE t.pubname='supabase_realtime' AND schemaname='public' AND tablename='queue_revisions'
  AND attnames::text[]=ARRAY['location_id','revision'] AND p.pubinsert AND p.pubupdate AND NOT p.puballtables) AS revision_publication,
  EXISTS (SELECT 1 FROM pg_class WHERE oid=revisions AND relrowsecurity) AS revision_rls,
  revisions IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM unnest(ARRAY['anon','authenticated']) api(role)
    WHERE NOT has_table_privilege(role,revisions,'SELECT') OR has_table_privilege(role,revisions,'DELETE,TRUNCATE')
      OR has_any_column_privilege(role,revisions,'INSERT,UPDATE')
  ) AS revision_access,
  EXISTS (SELECT 1 FROM pg_proc WHERE oid=token AND NOT prosecdef AND provolatile='s'
    AND has_function_privilege('anon',oid,'EXECUTE') AND has_function_privilege('authenticated',oid,'EXECUTE')) AS token_invoker,
  action IS NOT NULL AND has_function_privilege('authenticated',action,'EXECUTE')
    AND NOT has_function_privilege('anon',action,'EXECUTE') AS staff_action_access
FROM ids`;

export async function readCatalog(client, project) {
  stagingRef(project);
  const sql = await readFile(new URL('./staging-catalog.sql', import.meta.url), 'utf8');
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query('SET LOCAL search_path TO pg_catalog');
    const {rows:[settings]} = await client.query("SELECT current_setting('transaction_read_only') AS mode, current_setting('server_version_num')::int AS version, current_setting('TimeZone') AS zone");
    if (settings.mode !== 'on') throw Error('Read-only transaction required.');
    const {rows:[contracts]} = await client.query(boundaryChecks);
    const {rows:objects} = await client.query(sql);
    return { format: 1, project, version: settings.version, timezone: settings.zone, contracts, objects };
  } finally {
    await client.query('ROLLBACK');
  }
}

function indexCatalog(catalog, project) {
  if (catalog?.format !== 1 || catalog.project !== stagingRef(project) ||
      !Number.isInteger(catalog.version) || !catalog.timezone || !Array.isArray(catalog.objects) || !catalog.objects.length) {
    throw Error('Invalid catalog or project mismatch.');
  }
  if (!checks.every(check => typeof catalog.contracts?.[check] === 'boolean')) throw Error('Incomplete release checks.');
  const index = new Map();
  for (const {kind, name, digest} of catalog.objects) {
    if (typeof kind !== 'string' || !kind || typeof name !== 'string' || !name || !/^[0-9a-f]{64}$/.test(digest)) {
      throw Error('Invalid catalog object.');
    }
    const key = JSON.stringify([kind, name]);
    if (index.has(key)) throw Error('Duplicate object in catalog.');
    index.set(key, digest);
  }
  return index;
}

export function compareCatalogs(project, baseline, candidate) {
  const before = indexCatalog(baseline, project);
  const after = indexCatalog(candidate, project);
  const differences = checks.filter(check => !candidate.contracts[check]).map(check => 'failed release check ' + check);
  if (baseline.version !== candidate.version) differences.push('changed PostgreSQL version');
  if (baseline.timezone !== candidate.timezone) differences.push('changed timezone');
  for (const key of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    if (before.get(key) === after.get(key)) continue;
    const change = !before.has(key) ? 'added' : !after.has(key) ? 'removed' : 'changed';
    differences.push(change + ' ' + key);
  }
  return differences;
}

export function compareServiceRelease(project, baseline, candidate) {
  indexCatalog(baseline, project);
  indexCatalog(candidate, project);
  return serviceReleaseDrift(baseline, candidate);
}

async function main([action, project, ...files]) {
  stagingRef(project);
  if (action === 'capture' && !files.length) {
    const options = connectionOptions(project, process.env);
    const { Client } = createRequire(new URL('../tests/integration/package.json', import.meta.url))('pg');
    const client = new Client(options);
    try {
      await client.connect();
      const catalog = await readCatalog(client, project);
      console.log(JSON.stringify(catalog, null, 2));
    } catch {
      throw Error('Catalog read failed. Verify the approved staging endpoint, TLS trust and read-only account.');
    } finally { await client.end(); }
    return;
  }
  const services = action === 'preserve-services';
  if ((!services && action !== 'compare') || files.length !== 2) {
    throw Error('Use capture PROJECT, compare PROJECT REVIEWED.json CANDIDATE.json or preserve-services PROJECT SHIPPED.json CANDIDATE.json.');
  }
  const [before, after] = await Promise.all(files.map(async file => {
    try { return JSON.parse(await readFile(file, 'utf8')); }
    catch { throw Error('Could not read a valid local catalog snapshot.'); }
  }));
  const differences = services ? compareServiceRelease(project, before, after) : compareCatalogs(project, before, after);
  if (differences.length) {
    console.log(differences.join('\n'));
    process.exitCode = 1;
  } else if (services) {
    console.log('Shipped service contracts preserved. Calendar and translation objects already exist. Do not replay their CREATE statements. Full catalog review still required.');
  } else console.log('Catalog matches the reviewed snapshot (' + after.objects.length + ' objects).');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    // Never echo user-supplied JSON, connection options or remote exception text.
    console.error(error instanceof SyntaxError ? 'Invalid catalog JSON.' : error.message);
    process.exitCode = 2;
  });
}
