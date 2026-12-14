import {createHash} from 'node:crypto';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {imageScopeKey,validImageRepository} from './container-image.js';
export type ContainerTarget={scope:RuntimeScope;name:string;image:string;digest:string;port:number;healthPath:string;replicas:number;maxReplicas:number;runtime:'container'|'node'|'ssr';cpu:number;memoryMiB:number;resourceIdentity:string;operationIdentity:string;namespace:string};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const hash=(input:unknown)=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
export function fixedContainerTarget(scope:RuntimeScope,op:RuntimeOperation,target:'ecs'|'eks',allowAutoscaling=false):ContainerTarget|null{
 const p=op.plan,s=p.spec;
 if(p.kind!=='container'||s.target!==target||!['development','staging','production'].includes(scope.environment)||!op.approvedBy||op.approvedBy===op.requestedBy||
 !/^[a-z][a-z0-9-]{0,39}$/.test(p.name)||typeof s.image!=='string'||typeof s.healthPath!=='string'||!/^\/[a-zA-Z0-9/_-]{0,127}$/.test(s.healthPath)||
 !integer(s.port,1024,65535)||!integer(s.replicas,scope.environment==='production'?2:1,20)||!integer(s.maxReplicas,s.replicas,20)||(!allowAutoscaling&&s.maxReplicas!==s.replicas)||!integer(s.cpu,256,4096)||!integer(s.memoryMiB,512,16384))return null;
 const runtime=s.runtime??'container';
 if(runtime!=='container'&&runtime!=='node'&&runtime!=='ssr')return null;
 const [repository,digest,...rest]=s.image.split('@sha256:');
 if(rest.length||!repository||!validImageRepository(repository)||!digest||!/^[a-f0-9]{64}$/.test(digest))return null;
 if(target==='eks'&&s.cpu%128!==0)return null;
 if(target==='ecs'){
  const cpu=s.cpu,m=s.memoryMiB;
  if(!(cpu===256?[512,1024,2048].includes(m):cpu===512?m>=1024&&m<=4096&&m%1024===0:cpu===1024?m>=2048&&m<=8192&&m%1024===0:cpu===2048?m>=4096&&m<=16384&&m%1024===0:cpu===4096?m>=8192&&m<=16384&&m%1024===0:false))return null;
 }
 const namespace='pd-'+createHash('sha256').update(imageScopeKey(scope)).digest('hex').slice(0,32);
 return {scope:{...scope},name:p.name,image:s.image,digest,port:s.port,healthPath:s.healthPath,replicas:s.replicas,maxReplicas:s.maxReplicas,runtime,cpu:s.cpu,memoryMiB:s.memoryMiB,namespace,
  resourceIdentity:hash([imageScopeKey(scope),target,p.name]).slice(0,32),operationIdentity:hash([imageScopeKey(scope),target,p.name,op.id]).slice(0,32)};
}
export function containerContains(actual:unknown,expected:unknown):boolean{
 if(Array.isArray(expected))return Array.isArray(actual)&&actual.length===expected.length&&expected.every((v,i)=>containerContains(actual[i],v));
 if(expected!==null&&typeof expected==='object')return !!actual&&typeof actual==='object'&&!Array.isArray(actual)&&Object.entries(expected).every(([k,v])=>containerContains((actual as Record<string,unknown>)[k],v));
 return Object.is(actual,expected);
}
