import type {DeliveryDashboard,RuntimeDomain,RuntimeKind,RuntimeStatus} from '../../shared/runtime-operations.js';
import {runtimeKinds,runtimeDomain} from '../../shared/runtime-operations.js';
import {InputError} from '../input.js';
const statuses=new Set(['proposed','approved','cancelled','running','succeeded','failed','unknown']);
function kind(v:unknown,domain:RuntimeDomain):RuntimeKind{
 if(typeof v!=='string'||!runtimeKinds.includes(v as RuntimeKind)||runtimeDomain(v as RuntimeKind)!==domain)throw new InputError('Invalid dashboard record.',500);
 return v as RuntimeKind;
}
function status(v:unknown):RuntimeStatus{
 if(typeof v!=='string'||!statuses.has(v))throw new InputError('Invalid dashboard status.',500);
 return v as RuntimeStatus;
}
function integer(v:unknown,min=0){
 if(typeof v!=='number'&&typeof v!=='string'&&typeof v!=='bigint')throw new InputError('Invalid dashboard number.',500);
 const n=Number(v);if(!Number.isSafeInteger(n)||n<min)throw new InputError('Invalid dashboard number.',500);return n;
}
export function runtimeDashboard(domain:RuntimeDomain,counts:readonly Record<string,unknown>[],events:readonly Record<string,unknown>[]):DeliveryDashboard{
 if(events.length>100)throw new InputError('Invalid dashboard activity window.',500);
 return {basis:'operation-journal',activityLimit:100,
  counts:counts.map(r=>({kind:kind(r.kind,domain),status:status(r.status),count:integer(r.count,1)})),
  activity:events.map(r=>{
   if(typeof r.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(r.id)||typeof r.name!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(r.name)||typeof r.actor!=='string'||r.actor.length>200)throw new InputError('Invalid dashboard activity.',500);
   return {operationId:r.id,kind:kind(r.kind,domain),name:r.name,revision:integer(r.revision,1),status:status(r.status),actor:r.actor,at:integer(r.at)};
  })};
}
