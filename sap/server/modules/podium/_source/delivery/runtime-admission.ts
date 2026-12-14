import { InputError } from '../input.js';
import type { RuntimeOperation,RuntimePlan } from '../../shared/runtime-operations.js';

/** Pure policy shared by both stores; caller serializes admission for the complete tenant scope. */
export function admitRuntimePlan(plan:RuntimePlan,existing:readonly RuntimeOperation[],active:number){
 if(active>=50)throw new InputError('Active operation quota exceeded.',409);
 const lifecycle=['backup','restore','resize','rotate','delete'].includes(plan.kind);
 if(!lifecycle&&existing.some(op=>op.plan.kind===plan.kind&&op.plan.name===plan.name&&(['proposed','approved','running','unknown'].includes(op.status)||(plan.kind==='database'&&op.status==='succeeded'))))
  throw new InputError('Resolve the existing resource operation before requesting another.',409);
 if(lifecycle){
  const related=existing.filter(op=>op.plan.spec.resourceId===plan.spec.resourceId);
  if(related.some(op=>['proposed','approved','running','unknown'].includes(op.status)))throw new InputError('Resolve the active or uncertain lifecycle operation first.',409);
  if(related.some(op=>op.plan.kind==='delete'&&op.status==='succeeded'))throw new InputError('Database has been deleted.',409);
  const target=existing.find(op=>op.id===plan.spec.resourceId);
  if(!target||target.plan.kind!=='database'||target.status!=='succeeded')throw new InputError('A verified provisioned database is required.',409);
  if(plan.kind==='restore'){
   const backup=existing.find(op=>op.id===plan.spec.backupId);
   if(!backup||backup.plan.kind!=='backup'||backup.status!=='succeeded'||backup.plan.spec.resourceId!==plan.spec.resourceId)throw new InputError('A verified backup of this resource is required.',409);
  }
  if(plan.kind==='resize'){
   if(target.plan.spec.engine==='kafka')throw new InputError('Kafka topic storage is cluster-managed.');
   const minimum=Math.max(Number(target.plan.spec.storageGiB??0),...related.filter(op=>op.plan.kind==='resize'&&op.status==='succeeded').map(op=>Number(op.plan.spec.storageGiB)));
   if(Number(plan.spec.storageGiB)<minimum)throw new InputError('Storage shrink is not supported.',409);
  }
  if(plan.kind==='restore'){
   const targetName=plan.spec.targetName;
   if(existing.some(op=>op.plan.kind==='database'&&op.plan.name===targetName||op.plan.kind==='restore'&&op.plan.spec.targetName===targetName))throw new InputError('Restore target is already reserved.',409);
  }
 }
 if(plan.kind==='database'&&existing.some(op=>op.plan.kind==='restore'&&op.plan.spec.targetName===plan.name))throw new InputError('Name reserved by a restore operation.',409);
}
