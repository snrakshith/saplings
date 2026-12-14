import { createHash } from 'node:crypto';
import { createWorkloadPlan } from '@saplings/infra';
import { InputError, object } from '../input.js';
import {validSecretReference} from './secret-bindings.js';
import { runtimeKinds,mobilePlatforms,mobileFrameworks,databaseEngines,databaseTiers, type RuntimePlan, type RuntimeScope } from '../../shared/runtime-operations.js';

const dns = /^[a-z][a-z0-9-]{0,39}$/;
const image = /^[a-z0-9][a-z0-9._:/-]{0,450}@sha256:[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const commit = /^[a-f0-9]{40}$/;
function secretRef(v:unknown,label:string){if(!validSecretReference(v))throw new InputError('Invalid '+label+'.');return v;}
function only(v:Record<string,unknown>, keys:string[]) {
 if(Object.keys(v).some(k=>!keys.includes(k))) throw new InputError('Unknown configuration field.');
}
function string(v:unknown,pattern:RegExp,label:string):string {
 if(typeof v!=='string'||!pattern.test(v))throw new InputError('Invalid '+label+'.');return v;
}
function number(v:unknown,min:number,max:number,label:string):number {
 if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)throw new InputError('Invalid '+label+'.');return v;
}
function choice<T extends string>(v:unknown,options:readonly T[],label:string):T {
 if(typeof v!=='string'||!options.includes(v as T))throw new InputError('Invalid '+label+'.');return v as T;
}
const databaseOperators={postgres:'CloudNativePG',mongodb:'MongoDB Community',valkey:null,kafka:'Strimzi'} as const;
export const databaseOfferings=databaseEngines.map(engine=>({engine,operator:databaseOperators[engine],plans:databaseTiers}));
export function scopedNamespace(scope:RuntimeScope) {
 return 'pd-'+createHash('sha256').update(JSON.stringify([scope.projectId,scope.tenantId,scope.environment])).digest('hex').slice(0,32);
}
function cronPart(field:string,min:number,max:number) {
 return field.split(',').every(part=>{
  const [base,step,...extra]=part.split('/');
  if(extra.length||!base||step!==undefined&&(!/^\d{1,2}$/.test(step)||+step<1||+step>max-min+1))return false;
  if(base==='*')return true;
  const vals=base.split('-');
  if(vals.length>2||vals.some(x=>!/^\d{1,2}$/.test(x)||+x<min||+x>max))return false;
  return vals.length===1||+vals[0]!<=+vals[1]!;
 });
}
export function validateSchedule(v:unknown):string {
 if(typeof v!=='string'||v.length>80)throw new InputError('Invalid cron expression.');
 const fields=v.trim().split(/\s+/), ranges=[[0,59],[0,23],[1,31],[1,12],[0,6]];
 if(fields.length!==5||!fields.every((f,i)=>cronPart(f,ranges[i]![0]!,ranges[i]![1]!)))throw new InputError('Use a bounded five-field numeric cron expression.');
 return fields.join(' ');
}
export function runtimePlan(raw:unknown,scope:RuntimeScope):RuntimePlan {
 const v=object(raw);only(v,['kind','name','spec']);
 const kind=choice(v.kind,runtimeKinds,'operation kind'),name=string(v.name,dns,'resource name'),s=object(v.spec);
 let spec:Record<string,unknown>;
 switch(kind){
 case 'container': {
  only(s,['image','port','healthPath','replicas','target','runtime','cpu','memoryMiB','maxReplicas']);
  const target=choice(s.target,['eks','ecs'] as const,'deployment target'),runtime=choice(s.runtime,['node','ssr','container'] as const,'runtime');
  const replicas=number(s.replicas??(scope.environment==='production'?2:1),scope.environment==='production'?2:1,20,'replicas');
  const healthPath=string(s.healthPath??'/health',/^\/[a-zA-Z0-9/_-]{0,127}$/,'health path');
  spec={image:string(s.image,image,'immutable image'),port:number(s.port,1024,65535,'port'),healthPath,replicas,target,runtime,
    cpu:number(s.cpu??512,256,4096,'CPU units'),memoryMiB:number(s.memoryMiB??1024,512,16384,'memory'),
    maxReplicas:number(s.maxReplicas??replicas,replicas,20,'maximum replicas')};
  if(target==='eks'&&Number(spec.cpu)%128!==0)throw new InputError('EKS CPU units must be multiples of 128 (125 millicores).');
  if(target==='ecs'){
   const cpu=Number(spec.cpu),memory=Number(spec.memoryMiB);
   const valid=cpu===256?[512,1024,2048].includes(memory):cpu===512?memory>=1024&&memory<=4096&&memory%1024===0:cpu===1024?memory>=2048&&memory<=8192&&memory%1024===0:cpu===2048?memory>=4096&&memory<=16384&&memory%1024===0:cpu===4096?memory>=8192&&memory<=16384&&memory%1024===0:false;
   if(!valid)throw new InputError('Unsupported Fargate CPU/memory pair.');
  }
  break;
 }
 case 'mobile': {
  only(s,['repository','commit','platform','framework','channel','runtimeVersion','signingRef','rolloutPercent','releaseKind','androidApplicationId','iosBundleId','profileId']);
  const platform=choice(s.platform,mobilePlatforms,'mobile platform'),releaseKind=choice(s.releaseKind??'native',['native','ota'] as const,'release kind');
  const repo=string(s.repository,/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/,'repository').toLowerCase();
  spec={repository:repo,commit:string(s.commit,commit,'commit SHA'),platform,runner:platform==='ios'?'macos':'linux',
   framework:choice(s.framework,mobileFrameworks,'framework'),channel:string(s.channel,dns,'channel'),releaseKind,
   signingRef:secretRef(s.signingRef,'signing secret reference'),rolloutPercent:number(s.rolloutPercent??0,0,100,'rollout')};
  if(s.profileId!==undefined)spec.profileId=string(s.profileId,dns,'mobile profile ID');
  if(s.androidApplicationId!==undefined)spec.androidApplicationId=string(s.androidApplicationId,/^(?=.{3,150}$)[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/,'Android application ID');
  if(s.iosBundleId!==undefined)spec.iosBundleId=string(s.iosBundleId,/^(?=.{3,150}$)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/,'iOS bundle ID');
  if(releaseKind==='ota')spec.runtimeVersion=string(s.runtimeVersion,/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/,'runtime version');
  else if(s.runtimeVersion!==undefined)throw new InputError('Runtime version is only used for OTA.');
  break;
 }
 case 'database': {
  only(s,['engine','plan','storageGiB','partitions','replicas','retentionHours','serviceId']);
  const engine=choice(s.engine,databaseEngines,'engine'),plan=choice(s.plan,databaseTiers,'plan');
  if(engine==='kafka'){
   if(s.storageGiB!==undefined)throw new InputError('Kafka topic storage is cluster-managed.');
   spec={engine,plan,partitions:number(s.partitions??3,1,12,'partitions'),replicas:number(s.replicas??(plan==='critical'?3:1),1,3,'replicas'),retentionHours:number(s.retentionHours??168,1,720,'retention hours')};
  }else{
   if(['partitions','replicas','retentionHours'].some(k=>Object.hasOwn(s,k)))throw new InputError('Kafka-only configuration.');
   spec={engine,plan,storageGiB:number(s.storageGiB??10,1,200,'storage GiB'),tlsRequired:true,privateNetwork:true};
  }
  break;
 }
 case 'backup': {
  only(s,['resourceId','retentionDays','schedule','encryptionRef']);
  spec={resourceId:string(s.resourceId,uuid,'resource ID'),retentionDays:number(s.retentionDays??7,1,90,'retention days'),encryptionRef:secretRef(s.encryptionRef,'encryption reference')};
  if(s.schedule!==undefined)spec.schedule=validateSchedule(s.schedule);
  break;
 }
 case 'restore': {
  only(s,['resourceId','backupId','pointInTime','targetName']);
  spec={resourceId:string(s.resourceId,uuid,'resource ID'),backupId:string(s.backupId,uuid,'backup ID'),targetName:string(s.targetName,dns,'restore target')};
  if(s.pointInTime!==undefined){
   const at=string(s.pointInTime,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/,'UTC restore time');
   if(!Number.isFinite(Date.parse(at)))throw new InputError('Invalid restore time.');
   spec.pointInTime=at;
  }break;
 }
 case 'resize': only(s,['resourceId','storageGiB']);spec={resourceId:string(s.resourceId,uuid,'resource ID'),storageGiB:number(s.storageGiB,1,200,'storage GiB')};break;
 case 'rotate': only(s,['resourceId']);spec={resourceId:string(s.resourceId,uuid,'resource ID')};break;
 case 'delete': only(s,['resourceId','retainDays']);spec={resourceId:string(s.resourceId,uuid,'resource ID'),retainDays:number(s.retainDays,7,90,'retention days')};break;
 case 'scheduled-job': {
  only(s,['image','schedule','timeZone','overlap','timeoutSeconds','serviceId']);
  const timeZone=string(s.timeZone??'Etc/UTC',/^[a-zA-Z_+/-]{1,80}$/,'time zone');
  try{new Intl.DateTimeFormat('en',{timeZone}).format();}catch{throw new InputError('Invalid time zone.');}
  spec={image:string(s.image,image,'immutable image'),schedule:validateSchedule(s.schedule),timeZone,overlap:choice(s.overlap??'Forbid',['Forbid','Replace'] as const,'overlap policy'),timeoutSeconds:number(s.timeoutSeconds??900,30,3600,'timeout')};break;
 }
 }
 if((kind==='database'||kind==='scheduled-job')&&s.serviceId!==undefined)spec.serviceId=string(s.serviceId,dns,'Altair service ID');
 return {kind,name,spec};
}
/** Render-only preview, using existing infra package for EKS workload plans. */
/** CPU units use 1024 per vCPU across the delivery UI. Kubernetes uses millicores. */
export function eksResources(plan:RuntimePlan){
 const cpu=Number(plan.spec.cpu),memoryMiB=Number(plan.spec.memoryMiB);
 if(plan.kind!=='container'||plan.spec.target!=='eks'||!Number.isSafeInteger(cpu)||cpu<256||cpu>4096||cpu%128!==0||!Number.isSafeInteger(memoryMiB)||memoryMiB<512||memoryMiB>16384)throw new InputError('Invalid EKS sizing.');
 return {cpuMillis:cpu*1000/1024,memoryMiB};
}
export function containerPreview(scope:RuntimeScope,plan:RuntimePlan) {
 if(plan.kind!=='container'||plan.spec.target!=='eks'||scope.environment==='test')throw new InputError('EKS preview requires development, staging or production.');
 return createWorkloadPlan({name:plan.name,namespace:scopedNamespace(scope),environment:scope.environment,image:plan.spec.image,port:plan.spec.port,healthPath:plan.spec.healthPath,replicas:plan.spec.replicas,restrictIngress:true,resources:eksResources(plan)});
}
export function scheduledJobPreview(scope:RuntimeScope,plan:RuntimePlan) {
 if(plan.kind!=='scheduled-job')throw new InputError('Scheduled job required.');
 return {apiVersion:'batch/v1',kind:'CronJob',metadata:{name:plan.name,namespace:scopedNamespace(scope)},spec:{
 schedule:plan.spec.schedule,timeZone:plan.spec.timeZone,concurrencyPolicy:plan.spec.overlap,suspend:true,
 successfulJobsHistoryLimit:3,failedJobsHistoryLimit:3,jobTemplate:{spec:{backoffLimit:0,activeDeadlineSeconds:plan.spec.timeoutSeconds,template:{spec:{
 restartPolicy:'Never',automountServiceAccountToken:false,securityContext:{runAsNonRoot:true,seccompProfile:{type:'RuntimeDefault'}},
 containers:[{name:'job',image:plan.spec.image,resources:{requests:{cpu:'100m',memory:'128Mi'},limits:{cpu:'500m',memory:'512Mi'}},securityContext:{allowPrivilegeEscalation:false,readOnlyRootFilesystem:true,capabilities:{drop:['ALL']}}}]
 }}}}}};
}

/** Provider previews deliberately omit account, cluster and IAM binding. They are not apply-ready. */
export function ecsPreview(scope:RuntimeScope,plan:RuntimePlan){
 if(plan.kind!=='container'||plan.spec.target!=='ecs')throw new InputError('ECS container plan required.');
 return {applied:false,target:'ecs',namespace:scopedNamespace(scope),requirements:['trusted task execution role','private subnets','security groups','approved registry','load balancer and health checks'],taskDefinition:{
 family:scopedNamespace(scope)+'-'+plan.name,requiresCompatibilities:['FARGATE'],networkMode:'awsvpc',cpu:String(plan.spec.cpu),memory:String(plan.spec.memoryMiB),
 containerDefinitions:[{name:plan.name,image:plan.spec.image,essential:true,readonlyRootFilesystem:true,portMappings:[{containerPort:plan.spec.port,protocol:'tcp'}]}]
 },service:{desiredCount:plan.spec.replicas,maximumCount:plan.spec.maxReplicas,healthPath:plan.spec.healthPath}};
}
export function databasePreview(scope:RuntimeScope,plan:RuntimePlan){
 if(plan.kind!=='database')throw new InputError('Database plan required.');
 const {engine,plan:tier,storageGiB,partitions,replicas,retentionHours}=plan.spec;
 const metadata={name:plan.name,namespace:scopedNamespace(scope),labels:{'app.kubernetes.io/managed-by':'podium'}};
 const instances=tier==='critical'?3:tier==='standard'?2:1;
 const requirements=['dedicated namespace','operator compatibility','network policy','verified TLS','credential secret binding','readiness verification'];
 switch(engine){
 case 'postgres':return {applied:false,engine,requirements,manifest:{apiVersion:'postgresql.cnpg.io/v1',kind:'Cluster',metadata,spec:{instances,storage:{size:String(storageGiB)+'Gi'}}}};
 case 'mongodb':return {applied:false,engine,requirements:[...requirements,'approved MongoDB version and SCRAM user configuration'],manifest:null,desired:{members:tier==='critical'?3:1,storageGiB}};
 case 'kafka':return {applied:false,engine,requirements:[...requirements,'approved Strimzi cluster and principal binding'],manifest:null,desired:{partitions,replicas,retentionMs:Number(retentionHours)*3600000}};
 default:return {applied:false,engine,requirements:[...requirements,'select and qualify a Valkey operator'],manifest:null,desired:{storageGiB}};
 }
}
