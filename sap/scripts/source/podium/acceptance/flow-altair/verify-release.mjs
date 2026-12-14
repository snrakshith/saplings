import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { verifyReleaseEvidence } from './release-gate.mjs';

async function readJson(path, limit) {
  const f = await open(resolve(path), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size < 1 || stat.size > limit) throw Error('Invalid evidence input');
    const buffer = Buffer.alloc(limit + 1);
    let n = 0;
    while (n <= limit) {
      const {bytesRead} = await f.read(buffer, n, buffer.length - n, n);
      if (!bytesRead) break;
      n += bytesRead;
    }
    if (n !== stat.size || n > limit) throw Error('Invalid evidence input size');
    return JSON.parse(buffer.subarray(0,n).toString('utf8'));
  } finally { await f.close(); }
}
try {
  const [flag, policyPath, bundlePath, artifactRoot] = process.argv.slice(2);
  if (process.argv.length !== 6 || flag !== '--confirm-reviewed-local-inputs' || !policyPath || !bundlePath || !artifactRoot) throw Error('Explicit local confirmation required');
  const policy = await readJson(policyPath,1024*1024);
  const bundle = await readJson(bundlePath,4*1024*1024);
  const report = await verifyReleaseEvidence(policy,bundle,resolve(artifactRoot));
  console.log(JSON.stringify(report,null,2));
  if (report.decision === 'BLOCKED') process.exitCode = 1;
} catch {
  console.error('T10 release evidence rejected; inspect protected local inputs.');
  process.exitCode = 1;
}
