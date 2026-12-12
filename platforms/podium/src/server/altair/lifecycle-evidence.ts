import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
export type RestoreDrillEvidence={backupId:string;restoreId:string;checksumVerified:boolean;nativeConnectivity:boolean;elapsedMs:number;dataLossSeconds:number;isolatedTarget:boolean;cleanupVerified:boolean};
export function assessRestoreDrill(backup:RuntimeOperation,restore:RuntimeOperation,evidence:RestoreDrillEvidence,limits:{rtoMs:number;rpoSeconds:number}){
 if(backup.plan.kind!=='backup'||restore.plan.kind!=='restore'||backup.status!=='succeeded'||restore.status!=='succeeded'||restore.plan.spec.backupId!==backup.id||restore.plan.spec.resourceId!==backup.plan.spec.resourceId||evidence.backupId!==backup.id||evidence.restoreId!==restore.id||![evidence.elapsedMs,evidence.dataLossSeconds,limits.rtoMs,limits.rpoSeconds].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Invalid restore drill evidence.');
 const failed:string[]=[];
 if(!evidence.checksumVerified)failed.push('checksum');if(!evidence.nativeConnectivity)failed.push('connectivity');if(!evidence.isolatedTarget)failed.push('isolation');if(!evidence.cleanupVerified)failed.push('cleanup');if(evidence.elapsedMs>limits.rtoMs)failed.push('rto');if(evidence.dataLossSeconds>limits.rpoSeconds)failed.push('rpo');
 return {passed:failed.length===0,failed,elapsedMs:evidence.elapsedMs,dataLossSeconds:evidence.dataLossSeconds};
}
export type DriftEvidence={resourceId:string;identityVerified:boolean;desiredDigest:string;observedDigest:string|null;observedAt:number};
export function classifyDatabaseDrift(resource:RuntimeOperation,e:DriftEvidence,now=Date.now()){
 if(resource.plan.kind!=='database'||resource.status!=='succeeded'||e.resourceId!==resource.id||!e.identityVerified||!/^[a-f0-9]{64}$/.test(e.desiredDigest)||!Number.isSafeInteger(e.observedAt)||e.observedAt>now||e.observedAt<now-60000)return 'unknown' as const;
 if(e.observedDigest===null||!/^[a-f0-9]{64}$/.test(e.observedDigest))return 'unknown' as const;
 return e.desiredDigest===e.observedDigest?'in-sync' as const:'drifted' as const;
}
export type FinalizerEvidence={resourceId:string;deleteOperationId:string;uid:string;resourceVersion:string;retentionUntil:number;backupsVerified:boolean;dependentBindings:number;providerDeletionVerified:boolean;ownedFinalizer:boolean};
/** Only release our own finalizer after independent deletion and retention evidence.
 * No forced removal of foreign operator finalizers or Kubernetes deletion commands. */
export async function releaseOwnedFinalizer(port:{authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;observe(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<FinalizerEvidence|null>;remove(scope:RuntimeScope,uid:string,resourceVersion:string,finalizer:string):Promise<boolean>},scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal,now=Date.now){
 if(op.plan.kind!=='delete'||op.status!=='succeeded'||signal.aborted||!await port.authorize(scope,op))return false;
 const e=await port.observe(scope,op,signal);
 if(!e||e.deleteOperationId!==op.id||e.resourceId!==op.plan.spec.resourceId||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(e.uid)||!/^\d{1,30}$/.test(e.resourceVersion)||!Number.isSafeInteger(e.retentionUntil)||e.retentionUntil>now()||!e.backupsVerified||e.dependentBindings!==0||!e.providerDeletionVerified||!e.ownedFinalizer||signal.aborted||!await port.authorize(scope,op)||signal.aborted)return false;
 return port.remove(scope,e.uid,e.resourceVersion,'saplings.io/database-retention');
}
