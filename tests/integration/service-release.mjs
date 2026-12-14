import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { releasedRoutines } from '../../scripts/service-release.mjs';
import { compareServiceRelease, readCatalog } from '../../scripts/staging-catalog.mjs';
import { withCluster } from './cluster.mjs';

await withCluster(async ({pool}) => {
  const project = 'abcdefghijklmnopqrst';
  const db = await pool.connect();
  let branch;
  try {
    await db.query('SET ROLE anon');
    branch = await readCatalog(db, project);
  } finally {
    await db.query('RESET ROLE');
    db.release();
  }
  // Exercise actual table, trigger and policy fingerprints from the migrations.
  // The shipped routine inventory is simulated using the reviewed hashes. This
  // test never calls a deployed endpoint or claims to execute the old functions.
  const shared = branch.objects.filter(o => o.kind !== 'routine');
  const fakeDigest = 'a'.repeat(64);
  const released = { ...branch, objects: [...shared,
    {kind:'relation',name:'public.public_rate_limits',digest:fakeDigest},
    ...Object.entries(releasedRoutines).map(([name,source_digest]) =>
      ({kind:'routine',name,digest:fakeDigest,source_digest})),
  ]};
  assert.deepEqual(compareServiceRelease(project,released,released),[]);
  assert.throws(() => compareServiceRelease(project,released,{...released,project:'different'}));
  for (const [name, source] of Object.entries(releasedRoutines)) {
    if (!name.startsWith('calendar_private.')) continue;
    assert.equal(branch.objects.find(o=>o.kind==='routine' && o.name===name)?.source_digest,source);
  }
  const check = objects => compareServiceRelease(project,released,{...released,objects}).join('\n');
  const partial = {...released,objects:released.objects.filter(o=>o.name!=='calendar_private.offices.company_id')};
  assert.match(compareServiceRelease(project,partial,partial).join(' '),/incomplete or changed enrollment/);
  assert.match(check(released.objects.filter(o=>o.name!=='calendar_private.companies')),/missing calendar_private.companies/);
  assert.match(check(released.objects.map(o=>o.name==='public.service_translations'
    ? {...o,digest:fakeDigest} : o)),/drift.*service_translations/);
  assert.match(check(released.objects.filter(o=>o.name!=='public.service_text_editable_offices()')),/office access/);
  assert.match(check(released.objects.map(o=>o.name==='anon' ? {...o,digest:fakeDigest} : o)),/drift.*anon/);
  assert.match(check(released.objects.map(o=>o.name==='public.public_signage_board(uuid)'
    ? {...o,source_digest:undefined} : o)),/rate limit or visitor privacy/);
  const drift = check(branch.objects);
  for (const missing of ['public_signage_board','public_create_appointment','public_check_in',
    'rate_limit_hit','request_ip','kiosk_check_in','public_create_appointment_once']) assert.ok(drift.includes(missing));
  const dir = await mkdtemp(join(tmpdir(),'queueflow-service-release-'));
  try {
    const baseline = join(dir,'released.json'), candidate = join(dir,'branch.json');
    const cli = (ref, path) => spawnSync(process.execPath, [
      fileURLToPath(new URL('../../scripts/staging-catalog.mjs',import.meta.url)),
      'preserve-services',ref,baseline,path,
    ],{encoding:'utf8',env:{}});
    await writeFile(baseline,JSON.stringify(released));
    await writeFile(candidate,JSON.stringify(branch));
    assert.equal(cli(project,baseline).status,0);
    assert.equal(cli(project,candidate).status,1);
    assert.equal(cli('diadwozorwkzhexhjfgb',baseline).status,2);
  } finally { await rm(dir,{recursive:true,force:true}); }
  console.log('PASS offline service preservation, shared schema, absent limiter, changed board, new RPCs and office scope drift');
});
