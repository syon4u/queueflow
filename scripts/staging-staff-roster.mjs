import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { connectionOptions } from './staging-catalog.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pair = ({ staff_id, location_id }) => staff_id + '/' + location_id;
const ledger = 'queue_private.staff_offices';
const required = ['auth.users', 'public.profiles', 'public.user_roles', 'public.locations', 'public.appointments'];

function hasKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function parseRoster(bytes, project) {
  let doc;
  try { doc = JSON.parse(bytes); } catch { throw Error('Roster must be valid JSON.'); }
  if (!hasKeys(doc, ['format', 'project', 'approval', 'assignments']) || doc.format !== 1 ||
      doc.project !== project || typeof doc.approval !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(doc.approval) ||
      !Array.isArray(doc.assignments) || !doc.assignments.length) {
    throw Error('Expected a nonempty version 1 roster, matching staging project and approval record ID.');
  }
  const seen = new Set();
  return doc.assignments.map((row, index) => {
    if (!hasKeys(row, ['staff_id', 'location_id']) || ![row.staff_id, row.location_id].every(
      id => typeof id === 'string' && id.length === 36 && uuid.test(id))) {
      throw Error('Invalid staff/office UUID pair at row ' + (index + 1));
    }
    const normalized = { staff_id: row.staff_id.toLowerCase(), location_id: row.location_id.toLowerCase() };
    const key = pair(normalized);
    if (seen.has(key)) throw Error('Duplicate assignment at row ' + (index + 1) + ' ' + key);
    seen.add(key);
    return normalized;
  });
}

async function inspect(client, phase, assignments) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await client.query('SET LOCAL search_path TO pg_catalog');
    // PostgreSQL raises an error if a policy would silently filter this inventory.
    await client.query('SET LOCAL row_security TO off');
    const { rows: [mode] } = await client.query("SELECT current_setting('transaction_read_only') AS ro, current_setting('row_security') AS rls");
    if (mode.ro !== 'on' || mode.rls !== 'off') throw Error('Cannot establish a complete read-only inventory.');

    const { rows: relations } = await client.query(`SELECT n.nspname || '.' || c.relname AS name, c.relkind AS kind
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname || '.' || c.relname = ANY($1::text[])`, [[...required, ledger]]);
    const tables = new Map(relations.map(row => [row.name, row.kind]));
    for (const name of [...required, ledger]) {
      if (name === ledger && !tables.has(name) && phase === 'plan') continue;
      if (!['r', 'p'].includes(tables.get(name))) throw Error('Required staging table missing or unexpected type ' + name);
    }

    const staffIds = [...new Set(assignments.map(row => row.staff_id))];
    const { rows: users } = await client.query(`WITH staff AS (
        SELECT user_id FROM public.user_roles WHERE role::text='staff'
      ), candidates AS (
        SELECT unnest($1::uuid[]) AS id UNION SELECT user_id FROM staff
      )
      SELECT c.id, u.id IS NOT NULL AS account, p.id IS NOT NULL AS profile, s.user_id IS NOT NULL AS clerk
      FROM candidates c LEFT JOIN auth.users u ON u.id=c.id LEFT JOIN public.profiles p ON p.id=c.id
      LEFT JOIN staff s ON s.user_id=c.id ORDER BY c.id`, [staffIds]);
    const { rows: offices } = await client.query('SELECT id FROM public.locations');
    const actual = tables.has(ledger)
      ? (await client.query('SELECT staff_id, location_id FROM queue_private.staff_offices ORDER BY staff_id, location_id')).rows
      : [];
    const { rows: visits } = await client.query(`SELECT DISTINCT assigned_staff_id AS staff_id, location_id
      FROM public.appointments WHERE status='in_progress' ORDER BY assigned_staff_id, location_id`);
    const issues = [];
    const approved = new Set(assignments.map(pair)), mapped = new Set(staffIds);
    const knownOffices = new Set(offices.map(row => row.id));
    if (!users.some(user => user.clerk)) issues.push('No validated Staff membership found');
    for (const user of users) {
      if (!user.account) issues.push('Unknown Auth user ' + user.id);
      if (!user.profile) issues.push('Missing profile ' + user.id);
      if (!user.clerk) issues.push('Missing Staff role ' + user.id);
      if (!mapped.has(user.id)) issues.push('Staff omitted from roster ' + user.id);
    }
    for (const id of new Set(assignments.map(row => row.location_id))) {
      if (!knownOffices.has(id)) issues.push('Unknown office ' + id);
    }
    const existing = new Set(actual.map(pair));
    if (existing.size !== actual.length) issues.push('Duplicate pair in staging ledger');
    for (const key of existing) if (!approved.has(key)) issues.push('Existing grant absent from approval ' + key);
    for (const visit of visits) if (!approved.has(pair(visit))) issues.push('In-progress visit lacks covered clerk/office ' + pair(visit));
    if (phase === 'verify') {
      for (const key of approved) if (!existing.has(key)) issues.push('Approved pair missing from ledger ' + key);
    }
    return { issues, clerks: staffIds.length, pairs: approved.size, ledgerPresent: tables.has(ledger) };
  } finally {
    await client.query('ROLLBACK');
  }
}

async function openDatabase(options) {
  const { Client } = createRequire(new URL('../tests/integration/package.json', import.meta.url))('pg');
  const client = new Client(options);
  await client.connect();
  return client;
}

export async function runRoster(args, env = process.env, open = openDatabase, log = console.log) {
  const [phase, project, path] = args;
  if (args.length !== 3 || !['plan', 'verify'].includes(phase)) throw Error('Usage: staging-staff-roster.mjs plan|verify STAGING_REF APPROVED.json');
  const options = connectionOptions(project, env);
  let bytes;
  try { bytes = await readFile(path); } catch { throw Error('Could not read the approved roster file.'); }
  const assignments = parseRoster(bytes, project);
  const digest = createHash('sha256').update(bytes).digest('hex');
  let client, report;
  try {
    client = await open(options);
    report = await inspect(client, phase, assignments);
  } catch (error) {
    if (error.message.startsWith('Required staging table') || error.message === 'Cannot establish a complete read-only inventory.') throw error;
    // Connection errors may contain infrastructure identifiers. Log only a standard SQLSTATE.
    const code = /^[A-Z0-9]{5}$/.test(error.code) ? ' SQLSTATE ' + error.code : '';
    throw Error('Could not read the complete staging inventory.' + code);
  } finally {
    if (client) await client.end();
  }
  log(phase + ' roster SHA-256 ' + digest + ', clerks ' + report.clerks + ', pairs ' + report.pairs +
    ', staging ledger ' + (report.ledgerPresent ? 'present' : 'absent'));
  for (const issue of report.issues) log(issue);
  if (report.issues.length) return 1;
  log(phase === 'plan' ? 'Plan checks passed. Verify the loaded ledger before traffic resumes.' : 'Approved roster and staging ledger match.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await runRoster(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 2; }
}
