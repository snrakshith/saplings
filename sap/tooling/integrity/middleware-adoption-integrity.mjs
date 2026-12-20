// Narrow review exception for MW11 active original consumers; archived SAP inputs remain unchanged.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = new URL('../../../',import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('sap/docs/source-middleware-adoption.json',root)));
const allowed = new Set([
  'platforms/podium/package.json','platforms/podium/src/server/app.ts','platforms/podium/src/server/hosting-security.ts',
  'apps/siza/server/package.json','apps/siza/server/package-lock.json','apps/siza/server/src/server.js','apps/siza/server/src/siza.mjs',
]);
export const middlewareAdoptionRecords = manifest.records;
const records = new Map(middlewareAdoptionRecords.map(row=>[row.path,row]));
const invariant=(condition,message)=>{if(!condition)throw Error(message);};
const valid=sha=>/^[0-9a-f]{40}$/.test(sha);
invariant(manifest.schemaVersion===1&&valid(manifest.baselineCommit)&&valid(manifest.comparisonCommit)&&records.size===allowed.size&&records.size===middlewareAdoptionRecords.length,'Invalid middleware adoption manifest');
const git=(...args)=>execFileSync('git',args,{cwd:fileURLToPath(root),maxBuffer:10*1024*1024});
const hash=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
export function verifyMiddlewareAdoptionSource(path,beforeSha,afterSha) {
  const row=records.get(path);if(!row)return false;
  invariant(allowed.has(path)&&row.product===(path.startsWith('platforms/podium/')?'podium':'siza'),'Unreviewed middleware adoption path: '+path);
  invariant([row.priorSha,row.baseSha].includes(beforeSha)&&afterSha===row.adaptedSha,'Middleware adoption source hash mismatch: '+path);
  const prior=git('show',manifest.baselineCommit+':'+path),base=git('show',manifest.comparisonCommit+':'+path);
  invariant(hash(prior)===row.priorSha&&prior.length===row.priorSize&&hash(base)===row.baseSha,'Middleware adoption prior source mismatch: '+path);
  const adapted=readFileSync(new URL(path,root));
  invariant(hash(adapted)===row.adaptedSha&&adapted.length===row.adaptedSize,'Middleware adoption adapted source mismatch: '+path);
  return true;
}
// Validate later functional change before reconstructing the original import-only proof.
export function previousMiddlewareAdoptionBytes(path, expectedSha) {
  const row=records.get(path);if(!row)return undefined;
  invariant(row.priorSha===expectedSha,'Middleware adoption must preserve prior package migration: '+path);
  verifyMiddlewareAdoptionSource(path,row.priorSha,row.adaptedSha);
  return git('show',manifest.baselineCommit+':'+path);
}
