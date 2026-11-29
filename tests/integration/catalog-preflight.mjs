import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareCatalogs, connectionOptions, readCatalog } from '../../scripts/staging-catalog.mjs';

export async function verifyCatalogPreflight(pool) {
  const project = 'abcdefghijklmnopqrst';
  const env = {QUEUEFLOW_TARGET:'staging', QUEUEFLOW_STAGING_PROJECT_REF:project,
    QUEUEFLOW_STAGING_DB_USER:'fixture', QUEUEFLOW_STAGING_DB_PASSWORD:randomUUID()};
  for (const ref of ['diadwozorwkzhexhjfgb', project+'.supabase.co', '', 'https://'+project]) {
    assert.throws(() => connectionOptions(ref, {...env,QUEUEFLOW_STAGING_PROJECT_REF:ref}));
  }
  assert.throws(() => connectionOptions(project,{...env,QUEUEFLOW_TARGET:'production'}));
  assert.throws(() => connectionOptions(project,{...env,QUEUEFLOW_STAGING_PROJECT_REF:'different'}));
  const options = connectionOptions(project, {...env,PGHOST:'untrusted.invalid'});
  assert.equal(options.host,'db.'+project+'.supabase.co');
  assert.equal(options.ssl.rejectUnauthorized,true);
  assert.match(options.options,/default_transaction_read_only=on/);
  const client = await pool.connect();
  try {
    await client.query('SET ROLE anon');
    const before = await readCatalog(client,project);
    await client.query('RESET ROLE');
    const same = await readCatalog(client,project);
    assert.deepEqual(compareCatalogs(project,before,same),[]);
    assert.throws(() => compareCatalogs(project,before,{...same,project:'wrong'}));
    assert.throws(() => compareCatalogs(project,before,{...same,objects:[]}));
    assert.ok(Object.values(before.contracts).every(result => result === true));
    const leaked = JSON.stringify(before);
    assert.ok(!leaked.includes('SECURITY DEFINER') && !leaked.includes('CREATE POLICY'));
    assert.ok(before.objects.some(x=>x.kind==='trigger' && x.name.includes('auth.users.')));
    assert.ok(before.objects.some(x=>x.kind==='published table' && x.name==='public.queue_revisions'));
    // Only the local fixture builder mutates this disposable schema. The same
    // SELECT-only reader must detect semantic drift even when counts match.
    await client.query("CREATE POLICY fixture_catalog_probe ON public.locations FOR SELECT TO anon USING (false)");
    const withPolicy = await readCatalog(client,project);
    await client.query("ALTER POLICY fixture_catalog_probe ON public.locations USING (true)");
    const altered = await readCatalog(client,project);
    assert.deepEqual(compareCatalogs(project,withPolicy,altered),['changed ["policy","public.locations.fixture_catalog_probe"]']);
    await client.query('GRANT UPDATE(revision) ON public.queue_revisions TO anon');
    const unsafe = await readCatalog(client,project);
    assert.ok(compareCatalogs(project,unsafe,unsafe).includes('failed release check revision_access'));
    await client.query('REVOKE UPDATE(revision) ON public.queue_revisions FROM anon');
    await client.query('DROP POLICY fixture_catalog_probe ON public.locations');
    assert.deepEqual(compareCatalogs(project,before,await readCatalog(client,project)),[]);
    const dir = await mkdtemp(join(tmpdir(),'queueflow-preflight-'));
    try {
      const baseline = join(dir,'reviewed.json'), candidate = join(dir,'candidate.json');
      const cli = (...args) => spawnSync(process.execPath, [
        fileURLToPath(new URL('../../scripts/staging-catalog.mjs', import.meta.url)), ...args
      ], {encoding:'utf8',env:{}});
      await writeFile(baseline,JSON.stringify(before));
      await writeFile(candidate,JSON.stringify(same));
      assert.equal(cli('compare',project,baseline,candidate).status,0);
      await writeFile(candidate,JSON.stringify(altered));
      assert.equal(cli('compare',project,baseline,candidate).status,1);
      const refused = cli('capture','diadwozorwkzhexhjfgb');
      assert.equal(refused.status,2);
      assert.match(refused.stderr,/non-production/);
    } finally { await rm(dir,{recursive:true,force:true}); }
    console.log('PASS read-only catalog transaction, deterministic fingerprints, equal-count policy drift and production target rejection before connection');
  } finally { client.release(); }
}
