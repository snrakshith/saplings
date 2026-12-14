import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { requiredTasks, observationPayload, reviewPayload, verifyReleaseEvidence } from './release-gate.mjs';
import { checks, summarizeChecks, runDevelopmentChecks } from './development-gate.mjs';
const hash = v => createHash('sha256').update(v).digest('hex');
const encode = v => Buffer.from(JSON.stringify(v));
const sig = (p,k) => sign(null,encode(p),k).toString('base64url');
const pem = k => k.export({type:'spki',format:'pem'});
const now = 1800000000000;
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'pfa-release-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const collector = generateKeyPairSync('ed25519'), reviewer = generateKeyPairSync('ed25519');
  const target = {commit:'a'.repeat(40),campaign:'fixture',projectId:'alpha',tenantId:'tenant-a',environment:'test',releaseDigest:'b'.repeat(64)};
  const policy = {target,maxAgeMs:60000,collectorKeys:Object.fromEntries(requiredTasks.map(id=>[id,pem(collector.publicKey)])),reviewerKey:pem(reviewer.publicKey)};
  const observations = [];
  for (const taskId of requiredTasks) {
    const data = Buffer.from('test artifact '+taskId), evidenceDigest = hash(data);
    await writeFile(join(root,evidenceDigest+'.evidence'),data);
    const row = {taskId,mode:'isolated-live',outcome:'pass',evidenceDigest,observedAt:now-1000};
    observations.push({...row,signature:sig(observationPayload(target,row),collector.privateKey)});
  }
  const hashes = observations.map(r=>hash(encode(observationPayload(target,r))));
  const review = {decision:'accepted',reviewedAt:now,signature:sig(reviewPayload(target,hashes,now),reviewer.privateKey)};
  return {root,policy,bundle:{observations,review}};
}
test('complete signed evidence is eligible for approval but never automatically qualifies production',async t=>{
  const {root,policy,bundle}=await fixture(t);
  const r=await verifyReleaseEvidence(policy,bundle,root,now);
  assert.equal(r.results.length,12);
  assert.equal(r.reviewAccepted,true);
  assert.equal(r.productionQualified,false);
});
test('missing, failed, fixture, stale and cross-scope evidence cannot be approved',async t=>{
  const {root,policy,bundle}=await fixture(t);
  for(const variant of [
    {...bundle,observations:bundle.observations.slice(1)},
    {...bundle,observations:bundle.observations.map((r,i)=>i===0?{...r,outcome:'fail'}:r)},
    {...bundle,observations:bundle.observations.map((r,i)=>i===0?{...r,mode:'fixture'}:r)},
  ]) assert.equal((await verifyReleaseEvidence(policy,variant,root,now)).decision,'BLOCKED');
  assert.equal((await verifyReleaseEvidence(policy,bundle,root,now+60001)).decision,'BLOCKED');
  assert.equal((await verifyReleaseEvidence({...policy,target:{...policy.target,tenantId:'tenant-b'}},bundle,root,now)).decision,'BLOCKED');
});
test('tampered artifacts and review, duplicate tasks and non-independent keys fail closed',async t=>{
  const {root,policy,bundle}=await fixture(t);
  assert.equal((await verifyReleaseEvidence(policy,{...bundle,review:{...bundle.review,signature:bundle.observations[0].signature}},root,now)).decision,'BLOCKED');
  await assert.rejects(verifyReleaseEvidence(policy,{...bundle,observations:[...bundle.observations.slice(1),bundle.observations[1]]},root,now));
  await assert.rejects(verifyReleaseEvidence({...policy,reviewerKey:policy.collectorKeys[requiredTasks[0]]},bundle,root,now));
  await writeFile(join(root,bundle.observations[0].evidenceDigest+'.evidence'),'tampered');
  assert.equal((await verifyReleaseEvidence(policy,bundle,root,now)).decision,'BLOCKED');
});
test('development gate covers eleven task suites and blocks missing results',()=>{
  const commit='a'.repeat(40);
  const report=runDevelopmentChecks(commit,()=>0);
  assert.equal(checks.length,11);
  assert.equal(report.developmentGatePassed,true);
  assert.equal(report.productionQualified,false);
  assert.equal(summarizeChecks(commit,[]).developmentGatePassed,false);
  assert.throws(()=>summarizeChecks(commit,[report.results[0],report.results[0]]));
  let i=0;
  const failed=runDevelopmentChecks(commit,()=>++i===2?1:0);
  assert.equal(failed.developmentGatePassed,false);
  assert.equal(failed.results[1].outcome,'fail');
});
