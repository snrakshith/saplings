/** Qualification never becomes production-ready from fixture evidence. Each suite
 * is independently runnable against a host-owned target and checked by an external reviewer. */
export const qualificationCases={
 oidc:['issuer-audience','signature-expiry','nonce-state','session-revocation','tenant-membership','step-up','machine-emergency-denial'],
 sandbox:['non-root','read-only-root','isolated-network','no-host-mount','no-provider-credentials','resource-limits','artifact-containment'],
 backup:['encrypted-storage','restore-checksum','native-connectivity','isolated-target','rto','rpo','cleanup'],
 capacity:['bounded-concurrency','latency-budget','error-budget','queue-recovery','tenant-isolation'],
} as const;
export type QualificationSuite=keyof typeof qualificationCases;
export type QualificationEvidence={caseId:string;outcome:'pass'|'fail'|'blocked';evidenceDigest:string};
export function assessQualification(suite:QualificationSuite,evidence:readonly QualificationEvidence[],mode:'fixture'|'isolated-live'){
 if(!Object.hasOwn(qualificationCases,suite)||!['fixture','isolated-live'].includes(mode)||evidence.length>100)throw Error('Invalid qualification suite.');
 const required:readonly string[]=qualificationCases[suite],results=new Map<string,QualificationEvidence>();
 for(const e of evidence){
  if(!required.includes(e.caseId)||results.has(e.caseId)||!['pass','fail','blocked'].includes(e.outcome)||!/^[a-f0-9]{64}$/.test(e.evidenceDigest))throw Error('Invalid qualification evidence.');
  results.set(e.caseId,e);
 }
 const missing=required.filter(k=>!results.has(k)),failed=evidence.filter(e=>e.outcome==='fail').map(e=>e.caseId),blocked=evidence.filter(e=>e.outcome==='blocked').map(e=>e.caseId);
 const passed=missing.length===0&&failed.length===0&&blocked.length===0;
 return {suite,mode,passed,missing,failed,blocked,eligibleForIndependentReview:passed&&mode==='isolated-live',productionQualified:false as const};
}
