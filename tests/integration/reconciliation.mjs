import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = await mkdtemp(join(tmpdir(), 'queueflow-manifest-'));
try {
  const manifests = join(dir, 'migrations'), version = '20260101000000';
  await mkdir(manifests);
  await writeFile(join(manifests, version + '_fixture.sql'), '-- synthetic');
  await writeFile(join(dir, 'versions'), version);
  await writeFile(join(dir, 'before'), '\\restrict foo\nCREATE TABLE sample(id int);\n');
  await writeFile(join(dir, 'after'), '\\restrict bar\nCREATE TABLE sample(id int);\n');
  const compare = () => spawnSync('python3', [fileURLToPath(new URL('../../scripts/reconcile-migrations.py', import.meta.url)),
    join(dir,'versions'), join(dir,'before'), join(dir,'after'), '--migrations', manifests], { encoding:'utf8' });
  assert.equal(compare().status, 0);
  await writeFile(join(dir, 'versions'), '20260201000000');
  assert.match(compare().stdout, /hosted-only 1 20260201000000/);
  assert.equal(compare().status, 1);
  await writeFile(join(dir, 'versions'), version);
  await writeFile(join(dir, 'after'), 'ALTER TABLE sample ENABLE ROW LEVEL SECURITY;');
  assert.equal(compare().status, 1);
  console.log('PASS offline version drift and schema difference checks');
} finally { await rm(dir, {recursive:true, force:true}); }
