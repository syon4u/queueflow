import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRoster } from '../../scripts/staging-staff-roster.mjs';
import { withCluster } from './cluster.mjs';

const fixture = fileURLToPath(new URL('fixtures/approved-staff-offices.synthetic.json', import.meta.url));
const spec = JSON.parse(await readFile(fixture, 'utf8'));
const { ref: production } = JSON.parse(await readFile(new URL('../../src/integrations/supabase/production-project.json', import.meta.url)));
const { project, assignments } = spec;
const [dual, single] = [...new Set(assignments.map(row => row.staff_id))];
const [west, east] = [...new Set(assignments.map(row => row.location_id))];
const unknown = 'cccccccc-0000-4000-8000-000000000001';
const env = { QUEUEFLOW_TARGET: 'staging', QUEUEFLOW_STAGING_PROJECT_REF: project,
  QUEUEFLOW_STAGING_DB_USER: 'fixture', QUEUEFLOW_STAGING_DB_PASSWORD: 'unused' };
const script = fileURLToPath(new URL('../../scripts/staging-staff-roster.mjs', import.meta.url));
for (const target of [production, 'https://' + production + '.supabase.co', 'db.' + production + '.supabase.co']) {
  const cli = spawnSync(process.execPath, [script, 'plan', target, fixture], {
    encoding: 'utf8', env: { ...env, QUEUEFLOW_STAGING_PROJECT_REF: target },
  });
  assert.equal(cli.status, 2);
  assert.match(cli.stderr, /non-production staging project/);
}

const dir = await mkdtemp(join(tmpdir(), 'queueflow-roster-'));
try {
  await withCluster(async ({ pool, ids }) => {
    const path = join(dir, 'approved.json');
    let opened = 0;
    const queries = [];
    // Only this test supplies a connection factory. The CLI has no host override.
    async function localClient(options) {
      assert.equal(options.host, 'db.' + project + '.supabase.co');
      assert.equal(options.ssl.rejectUnauthorized, true);
      assert.match(options.options, /default_transaction_read_only=on/);
      const client = await pool.connect();
      opened++;
      return {
        query(sql, values) { queries.push(sql); return client.query(sql, values); },
        end() { client.release(); },
      };
    }
    async function check(phase, doc = spec) {
      await writeFile(path, JSON.stringify(doc));
      const messages = [];
      const code = await runRoster([phase, project, doc === spec ? fixture : path], env, localClient, msg => messages.push(msg));
      return { code, report: messages.join('\n') };
    }
    const withPairs = pairs => ({ ...spec, assignments: pairs });
    const fails = async (phase, doc, reason) => {
      const result = await check(phase, doc);
      assert.equal(result.code, 1, result.report);
      assert.match(result.report, reason);
    };
    for (const target of [production, 'https://' + production + '.supabase.co']) {
      await assert.rejects(runRoster(['verify', target, fixture], { ...env, QUEUEFLOW_STAGING_PROJECT_REF: target }, localClient), /non-production/);
    }
    await assert.rejects(runRoster(['plan', project, fixture], { ...env, QUEUEFLOW_TARGET: 'production' }, localClient), /do not match/);
    await assert.rejects(check('plan', { ...spec, project: 'xxxxxxxxxxxxxxxxxxxx' }), /matching staging project/);
    await assert.rejects(check('plan', { ...spec, approval: '' }), /approval record/);
    await assert.rejects(check('plan', withPairs([])), /nonempty/);
    await assert.rejects(check('plan', withPairs([{ staff_id: 'invalid', location_id: west }])), /Invalid staff\/office/);
    await assert.rejects(check('plan', withPairs([...assignments,
      { staff_id: dual.toUpperCase(), location_id: west.toUpperCase() }])), /Duplicate assignment at row 4/);
    assert.equal(opened, 0, 'unsafe targets and malformed approvals must fail before connecting');

    for (const office of [west, east]) {
      await pool.query("INSERT INTO public.locations(id,name,queue_status,max_capacity) VALUES ($1,'Synthetic','open',9)", [office]);
    }
    for (const [index, clerk] of [dual, single].entries()) {
      await pool.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [clerk, 'clerk' + index + '@example.test']);
      await pool.query("INSERT INTO public.user_roles VALUES ($1,'staff')", [clerk]);
    }
    // Signup also added the customer role. A different profile office cannot add to the approved two-office roster.
    await pool.query('UPDATE public.profiles SET location_id=$1 WHERE id=$2', [west, single]);
    await fails('plan', spec, /Staff omitted from roster/);
    // Retire the two cluster bootstrap clerks, whose synthetic profiles have no Auth account.
    await pool.query('DELETE FROM queue_private.staff_offices WHERE staff_id=ANY($1::uuid[])', [[ids.staff, ids.other]]);
    await pool.query("DELETE FROM public.user_roles WHERE role='staff' AND user_id=ANY($1::uuid[])", [[ids.staff, ids.other]]);

    await pool.query('ALTER TABLE queue_private.staff_offices RENAME TO fixture_parked_ledger');
    const pre = await check('plan');
    assert.equal(pre.code, 0, pre.report);
    assert.match(pre.report, /staging ledger absent/);
    await assert.rejects(check('verify'), /Required staging table missing/);
    await pool.query('ALTER TABLE queue_private.fixture_parked_ledger RENAME TO staff_offices');
    await fails('verify', spec, /Approved pair missing from ledger/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM queue_private.staff_offices')).rows[0].n, 0);

    for (const { staff_id, location_id } of assignments) {
      await pool.query('INSERT INTO queue_private.staff_offices VALUES ($1,$2)', [staff_id, location_id]);
    }
    const snapshot = async () => (await pool.query('SELECT staff_id, location_id FROM queue_private.staff_offices ORDER BY staff_id, location_id')).rows;
    const before = await snapshot();
    assert.equal((await check('verify')).code, 0);
    await fails('plan', withPairs(assignments.slice(1)), /Existing grant absent from approval/);
    await fails('verify', withPairs(assignments.slice(1)), /Existing grant absent from approval/);
    await fails('plan', withPairs(assignments.slice(0, 2)), new RegExp('Staff omitted from roster ' + single));
    await fails('plan', withPairs([...assignments, { staff_id: dual, location_id: unknown }]), /Unknown office/);
    const absent = withPairs([...assignments, { staff_id: unknown, location_id: west }]);
    await fails('plan', absent, /Unknown Auth user/);
    await fails('plan', absent, /Missing profile/);
    await pool.query('INSERT INTO auth.users(id,email) VALUES ($1,$2)', [unknown, 'fixture-power@example.test']);
    await pool.query("INSERT INTO public.user_roles VALUES ($1,'power_user')", [unknown]);
    await fails('plan', absent, new RegExp('Missing Staff role ' + unknown));

    const visit = await pool.query(`INSERT INTO public.appointments(location_id,service_id,status,assigned_staff_id,scheduled_time)
      VALUES ($1,$2,'in_progress',$3,now()) RETURNING id`, [ids.site, ids.short, dual]);
    await fails('plan', spec, new RegExp('In-progress visit lacks covered clerk/office ' + dual + '/' + ids.site));
    await pool.query("UPDATE public.appointments SET status='completed' WHERE id=$1", [visit.rows[0].id]);
    assert.deepEqual(await snapshot(), before);

    // A reader with all the SELECT grants but only policy-filtered rows must fail.
    await pool.query('CREATE ROLE fixture_roster_filtered');
    await pool.query('GRANT USAGE ON SCHEMA auth, queue_private TO fixture_roster_filtered');
    await pool.query(`GRANT SELECT ON auth.users, public.profiles, public.user_roles, public.locations,
      public.appointments, queue_private.staff_offices TO fixture_roster_filtered`);
    const leased = await pool.connect();
    try {
      const borrowed = { query: (sql, params) => leased.query(sql, params), end() {} };
      await leased.query('SET ROLE fixture_roster_filtered');
      await assert.rejects(runRoster(['plan', project, fixture], env, () => borrowed), /SQLSTATE 42501/);
      await leased.query('RESET ROLE');
      // Confirm transaction mode at the actual inventory read even with a write-capable fixture owner.
      let challenged = false;
      const probe = { ...borrowed, async query(sql, params) {
        if (sql.startsWith('WITH staff')) {
          await leased.query('SAVEPOINT fixture_probe');
          await assert.rejects(leased.query('INSERT INTO public.locations(id) VALUES ($1)', [unknown]), { code: '25006' });
          await leased.query('ROLLBACK TO SAVEPOINT fixture_probe');
          challenged = true;
        }
        return borrowed.query(sql, params);
      } };
      assert.equal(await runRoster(['verify', project, fixture], env, () => probe, () => {}), 0);
      assert.ok(challenged);
      assert.equal((await leased.query('SELECT id FROM public.locations WHERE id=$1', [unknown])).rowCount, 0);
    } finally { leased.release(); }
    assert.deepEqual(await snapshot(), before);
    assert.equal(queries.filter(q => q.startsWith('BEGIN')).length, queries.filter(q => q === 'ROLLBACK').length);
    console.log('PASS staging roster CLI target refusal, plan before ledger, exact loaded grants, Staff/office/visit coverage, filtered reader refusal and read-only rollback');
  });
} finally {
  await rm(dir, { recursive: true, force: true });
}
