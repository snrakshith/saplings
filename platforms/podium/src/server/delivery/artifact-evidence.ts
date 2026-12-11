import { createPublicKey,verify } from 'node:crypto';
import type { RuntimeScope } from '../../shared/runtime-operations.js';
export type ArtifactEvidence = {
 scope:RuntimeScope; operationId:string; sourceCommit:string; artifactDigest:string; builderId:string; issuedAt:number;
};
const safeId=/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;
/** Canonical signed statement, distinct from a full SLSA/in-toto attestation. */
export function artifactEvidenceBytes(e:ArtifactEvidence){
 if(!e||!e.scope||![e.scope.projectId,e.scope.tenantId,e.operationId,e.builderId].every(x=>typeof x==='string'&&safeId.test(x))||
 !['development','staging','production','test'].includes(e.scope.environment)||!/^[a-f0-9]{40}$/.test(e.sourceCommit)||!/^[a-f0-9]{64}$/.test(e.artifactDigest)||
 !Number.isSafeInteger(e.issuedAt)||e.issuedAt<0)throw Error('Invalid artifact evidence.');
 return Buffer.from(JSON.stringify(['saplings-artifact-evidence-v1',e.scope.projectId,e.scope.tenantId,e.scope.environment,e.operationId,e.sourceCommit,e.artifactDigest,e.builderId,e.issuedAt]));
}
/** The trusted key is resolved by the host, never supplied by a browser or builder receipt. */
export function verifyArtifactEvidence(e:ArtifactEvidence,signature:string,expected:ArtifactEvidence,trustedPublicKey:string,now=Date.now()){
 try{
  if(!/^[A-Za-z0-9_-]{86}$/.test(signature)||e.issuedAt>now+30000||now-e.issuedAt>24*60*60*1000)return false;
  const bytes=artifactEvidenceBytes(e),target=artifactEvidenceBytes(expected);
  if(!bytes.equals(target))return false;
  const key=createPublicKey(trustedPublicKey);
  return key.asymmetricKeyType==='ed25519'&&verify(null,bytes,key,Buffer.from(signature,'base64url'));
 }catch{return false;}
}
