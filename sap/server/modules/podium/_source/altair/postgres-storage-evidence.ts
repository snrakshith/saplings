import {object} from '../input.js';
/** Integral quantities returned by the supported CNPG storage profile. Unknown units
 * fail closed, rather than incorrectly treating an unobserved expansion as complete. */
function bytes(value:unknown):bigint|null{
 if(typeof value!=='string'||value.length>32)return null;
 const m=/^(0|[1-9][0-9]*)(Ki|Mi|Gi|Ti)?$/.exec(value);
 if(!m)return null;
 const shifts:Record<string,bigint>={Ki:10n,Mi:20n,Gi:30n,Ti:40n};
 return BigInt(m[1]!)<<(shifts[m[2]??'']??0n);
}
/** Supported profile uses one PG_DATA claim per instance, no separate WAL/tablespace.
 * A claim is not evidence merely because the requested size has changed. */
export function verifyPostgresDataClaims(raw:unknown,expected:{namespace:string;name:string;clusterUid:string;instances:number;storageGiB:number}){
 try{
  const list=object(raw);
  if(!Number.isSafeInteger(expected.instances)||expected.instances<1||expected.instances>3||!Number.isSafeInteger(expected.storageGiB)||expected.storageGiB<1||expected.storageGiB>200||
   !Array.isArray(list.items)||list.items.length!==expected.instances)return false;
  const minimum=BigInt(expected.storageGiB)<<30n,seen=new Set<string>(),volumes=new Set<string>();
  for(const item of list.items){
   const v=object(item),meta=object(v.metadata),labels=object(meta.labels),spec=object(v.spec),status=object(v.status);
   const instance=labels['cnpg.io/instanceName'];
   if(v.kind!=='PersistentVolumeClaim'||meta.namespace!==expected.namespace||meta.deletionTimestamp!=null||
    labels['cnpg.io/cluster']!==expected.name||labels['cnpg.io/pvcRole']!=='PG_DATA'||typeof instance!=='string'||
    !instance.startsWith(expected.name+'-')||!/^[a-z0-9-]+$/.test(instance)||meta.name!==instance||seen.has(instance)||
    !Array.isArray(meta.ownerReferences)||!meta.ownerReferences.some(ref=>{const r=object(ref);return r.apiVersion==='postgresql.cnpg.io/v1'&&r.kind==='Cluster'&&r.name===expected.name&&r.uid===expected.clusterUid;}))return false;
   const request=bytes(object(object(spec.resources).requests).storage),capacity=bytes(object(status.capacity).storage);
   if(status.phase!=='Bound'||typeof spec.volumeName!=='string'||!spec.volumeName||volumes.has(spec.volumeName)||request===null||capacity===null||request<minimum||capacity<minimum||
    !Array.isArray(status.conditions??[])||(status.conditions as unknown[]|undefined)?.some(c=>{const v=object(c);return ['Resizing','FileSystemResizePending'].includes(String(v.type))&&v.status!=='False';}))return false;
   seen.add(instance);volumes.add(spec.volumeName);
  }
  return true;
 }catch{return false;}
}
