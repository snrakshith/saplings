import {InputError} from '../input.js';
import {runtimeKinds,runtimeDomain,type RuntimeKind,type RuntimeStatus,type RuntimeDomain,type RuntimeOperation,type RuntimeInventoryQuery} from '../../shared/runtime-operations.js';
const statuses=new Set(['proposed','approved','cancelled','running','succeeded','failed','unknown']);
const cursorPattern=/^(0|[1-9][0-9]{0,15}):([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export function parseInventoryCursor(value:unknown){
 const match=typeof value==='string'?cursorPattern.exec(value):null;
 if(!match||!Number.isSafeInteger(Number(match[1])))throw new InputError('Invalid inventory cursor.');
 return {at:Number(match[1]),id:match[2]!};
}
export function inventoryQuery(domain:RuntimeDomain,raw:unknown){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new InputError('Invalid inventory query.');
 const q=raw as Record<string,unknown>,input:RuntimeInventoryQuery={};
 if(Object.keys(q).some(k=>!['cursor','kind','status','resourceId'].includes(k)))throw new InputError('Unknown inventory filter.');
 if(q.kind!==undefined){if(typeof q.kind!=='string'||!runtimeKinds.includes(q.kind as RuntimeKind)||runtimeDomain(q.kind as RuntimeKind)!==domain)throw new InputError('Invalid inventory kind.');input.kind=q.kind as RuntimeKind;}
 if(q.status!==undefined){if(typeof q.status!=='string'||!statuses.has(q.status))throw new InputError('Invalid inventory status.');input.status=q.status as RuntimeStatus;}
 if(q.resourceId!==undefined){if(domain!=='altair'||typeof q.resourceId!=='string'||!/^([a-f0-9]{8})(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(q.resourceId))throw new InputError('Invalid resource filter.');input.resourceId=q.resourceId;}
 let before:{at:number;id:string}|undefined;
 if(q.cursor!==undefined){before=parseInventoryCursor(q.cursor);input.cursor=q.cursor as string;}
 return {input,kind:input.kind,status:input.status,resourceId:input.resourceId,before};
}
export function inventoryPage<T extends Pick<RuntimeOperation,'createdAt'|'id'>>(rows:T[]):{operations:T[];nextCursor:string|null}{
 const operations=rows.slice(0,100),last=operations[operations.length-1];
 return {operations,nextCursor:rows.length>100&&last?last.createdAt+':'+last.id:null};
}
