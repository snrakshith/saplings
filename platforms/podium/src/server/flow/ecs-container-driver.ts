import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {object} from '../input.js';
import {imageScopeKey} from './container-image.js';
import {containerRuntimeProfile} from './container-runtime-profile.js';
import {containerContains,fixedContainerTarget,type ContainerTarget} from './container-target.js';
type Input=Parameters<RuntimeDriver['execute']>[0];
type Read=Parameters<RuntimeDriver['observe']>[0];
export type EcsContainerBinding={scope:RuntimeScope;name:string;account:string;region:string;cluster:string;service:string;subnets:readonly string[];securityGroups:readonly string[];executionRoleArn:string;namespaceArn:string;discoveryName:string};
type Run=(args:string[],signal:AbortSignal)=>Promise<unknown>;
export type EcsContainerHost={
 bindings:readonly EcsContainerBinding[];run:Run;
 authorize(scope:RuntimeScope,op:RuntimeOperation):Promise<boolean>;
 /** Independently confirm private subnet/SG, namespace and IAM ownership and approved runtime image. */
 qualify(scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 /** Fenced, durable, at-most-once execution with no automatic replay on unknown writes. */
 dispatch(input:Input,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 /** Native HTTP probe from the bound Service Connect client network. Never use public DNS or browser input. */
 probe(input:Read & {hostname:string;port:number;path:string}):Promise<boolean>;
};
const name=/^[a-zA-Z0-9_-]{1,128}$/;
const dns=/^[a-z][a-z0-9-]{0,39}$/;
const sameSet=(a:unknown,b:readonly string[])=>Array.isArray(a)&&a.length===b.length&&new Set(a).size===b.length&&b.every(x=>a.includes(x));
const list=(v:unknown):Record<string,unknown>[]=>{if(!Array.isArray(v)||v.length>100)throw Error('Invalid ECS observation.');return v.map(object);};
const ecsPrefix=(b:EcsContainerBinding)=>'arn:aws:ecs:'+b.region+':'+b.account+':';
const serviceArn=(b:EcsContainerBinding)=>ecsPrefix(b)+'service/'+b.cluster+'/'+b.service;
const clusterArn=(b:EcsContainerBinding)=>ecsPrefix(b)+'cluster/'+b.cluster;
const key=(scope:RuntimeScope,n:string)=>imageScopeKey(scope)+'|'+n;
/** Existing dedicated private Fargate service profile, no account/bootstrap, public
 * IP, autoscaling, arbitrary role, or traffic-shifting mutation. */
export function createEcsRuntimeDriver(host:EcsContainerHost):RuntimeDriver{
 const bindings=new Map<string,EcsContainerBinding>(),physical=new Set<string>();
 for(const b of host.bindings){
  const k=key(b.scope,b.name),p=serviceArn(b);
  if(!dns.test(b.name)||!/^\d{12}$/.test(b.account)||!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(b.region)||!name.test(b.cluster)||!name.test(b.service)||
   !b.executionRoleArn.startsWith('arn:aws:iam::'+b.account+':role/')||!/^arn:aws:iam::[0-9]{12}:role\/[A-Za-z0-9+=,.@_/-]{1,128}$/.test(b.executionRoleArn)||
   !b.namespaceArn.startsWith('arn:aws:servicediscovery:'+b.region+':'+b.account+':namespace/ns-')||!dns.test(b.discoveryName)||
   !b.subnets.length||b.subnets.length>16||new Set(b.subnets).size!==b.subnets.length||!b.subnets.every(x=>/^subnet-[a-f0-9]{8,17}$/.test(x))||
   !b.securityGroups.length||b.securityGroups.length>5||new Set(b.securityGroups).size!==b.securityGroups.length||!b.securityGroups.every(x=>/^sg-[a-f0-9]{8,17}$/.test(x))||bindings.has(k)||physical.has(p))throw Error('Invalid ECS binding.');
  bindings.set(k,structuredClone(b));physical.add(p);
 }
 if(!bindings.size||bindings.size>100)throw Error('Invalid ECS binding count.');
 function target(input:Read){const t=fixedContainerTarget(input.scope,input.operation,'ecs'),b=t&&bindings.get(key(input.scope,t.name));return t&&b?{t,b}:null;}
 const allowed=async(i:Read)=>!i.signal.aborted&&await host.authorize(i.scope,i.operation)&&await host.qualify(i.scope,i.operation,i.signal)&&!i.signal.aborted;
 const call=(b:EcsContainerBinding,signal:AbortSignal,args:string[])=>host.run([...args,'--region',b.region],signal);
 function tags(t:ContainerTarget){return [{key:'saplings:resource',value:t.resourceIdentity},{key:'saplings:operation',value:t.operationIdentity}];}
 function family(t:ContainerTarget){return t.namespace+'-'+t.name;}
 function task(b:EcsContainerBinding,t:ContainerTarget){
  const profile=containerRuntimeProfile(t);
  return {family:family(t),requiresCompatibilities:['FARGATE'],networkMode:'awsvpc',cpu:String(t.cpu),memory:String(t.memoryMiB),executionRoleArn:b.executionRoleArn,
   runtimePlatform:{operatingSystemFamily:'LINUX',cpuArchitecture:'X86_64'},containerDefinitions:[{name:t.name,image:t.image,essential:true,user:'1001',readonlyRootFilesystem:true,
    ...(profile?{environment:profile.environment}:{}),linuxParameters:{capabilities:{drop:['ALL']}},portMappings:[{name:'http',containerPort:t.port,protocol:'tcp',appProtocol:'http'}],
    healthCheck:{command:['CMD','curl','--fail','--silent','--max-time','3','http://127.0.0.1:'+t.port+t.healthPath],interval:10,timeout:5,retries:3,startPeriod:profile?.startPeriod??30}}]};
 }
 async function service(b:EcsContainerBinding,t:ContainerTarget,signal:AbortSignal){
  const caller=object(await call(b,signal,['sts','get-caller-identity']));
  if(caller.Account!==b.account)throw Error('ECS account mismatch.');
  const data=object(await call(b,signal,['ecs','describe-services','--cluster',clusterArn(b),'--services',serviceArn(b),'--include','TAGS']));
  const services=list(data.services);
  if(services.length!==1||list(data.failures??[]).length)throw Error('ECS service unavailable.');
  const s=services[0]!,network=object(object(s.networkConfiguration).awsvpcConfiguration),connect=object(s.serviceConnectConfiguration),entries=list(connect.services);
  if(s.serviceArn!==serviceArn(b)||s.clusterArn!==clusterArn(b)||s.status!=='ACTIVE'||s.schedulingStrategy!=='REPLICA'||s.launchType!=='FARGATE'||object(s.deploymentController).type!=='ECS'||
   network.assignPublicIp!=='DISABLED'||!sameSet(network.subnets,b.subnets)||!sameSet(network.securityGroups,b.securityGroups)||
   !list(s.tags??[]).some(tag=>tag.key==='saplings:resource'&&tag.value===t.resourceIdentity)||connect.enabled!==true||connect.namespace!==b.namespaceArn||
   entries.length!==1||!containerContains(entries[0],{portName:'http',discoveryName:b.discoveryName,clientAliases:[{port:t.port,dnsName:b.discoveryName}]}))throw Error('ECS service binding mismatch.');
  return s;
 }
 async function taskDefinition(b:EcsContainerBinding,t:ContainerTarget,arn:string,signal:AbortSignal){
  if(!arn.startsWith(ecsPrefix(b)+'task-definition/'+family(t)+':')||!/^\d+$/.test(arn.slice(arn.lastIndexOf(':')+1)))return false;
  const r=object(await call(b,signal,['ecs','describe-task-definition','--task-definition',arn,'--include','TAGS']));
  const td=object(r.taskDefinition),observed=list(r.tags??[]);
  return td.taskDefinitionArn===arn&&td.status==='ACTIVE'&&containerContains(td,task(b,t))&&tags(t).every(tag=>observed.some(v=>containerContains(v,tag)));
 }
 return {
  async authorize(scope,op){return !!target({scope,operation:op,signal:new AbortController().signal})&&await host.authorize(scope,op);},
  async execute(input){
   const d=target(input);if(!d||!await allowed(input))return 'rejected-before-write';
   const {b,t}=d;
   await service(b,t,input.signal);
   if(!await allowed(input))return 'rejected-before-write';
   return host.dispatch(input,async()=>{
    if(!await allowed(input))throw Error('ECS authorization changed.');
    const before=await service(b,t,input.signal);
    if(await taskDefinition(b,t,String(before.taskDefinition),input.signal)&&before.desiredCount===t.replicas)return;
    const registered=object(await call(b,input.signal,['ecs','register-task-definition','--cli-input-json',JSON.stringify({...task(b,t),tags:tags(t)})]));
    const arn=String(object(registered.taskDefinition).taskDefinitionArn);
    if(!await taskDefinition(b,t,arn,input.signal)||!await allowed(input))throw Error('ECS task receipt unavailable.');
    const current=await service(b,t,input.signal);
    if(current.taskDefinition!==before.taskDefinition||current.desiredCount!==before.desiredCount||!await allowed(input))throw Error('ECS service changed.');
    await call(b,input.signal,['ecs','update-service','--cluster',clusterArn(b),'--service',serviceArn(b),'--task-definition',arn,'--desired-count',String(t.replicas)]);
   });
  },
  async observe(input){
   try{
    const d=target(input);if(!d||!await allowed(input))return 'unknown';const {b,t}=d;
    const s=await service(b,t,input.signal),arn=String(s.taskDefinition),deployments=list(s.deployments);
    if(s.desiredCount!==t.replicas||s.runningCount!==t.replicas||s.pendingCount!==0||deployments.length!==1||
     !containerContains(deployments[0],{status:'PRIMARY',taskDefinition:arn,rolloutState:'COMPLETED',desiredCount:t.replicas,runningCount:t.replicas,pendingCount:0})||!await taskDefinition(b,t,arn,input.signal))return 'unknown';
    const ids=object(await call(b,input.signal,['ecs','list-tasks','--cluster',clusterArn(b),'--service-name',b.service,'--desired-status','RUNNING']));
    if(ids.nextToken||!Array.isArray(ids.taskArns)||ids.taskArns.length!==t.replicas||new Set(ids.taskArns).size!==t.replicas||!ids.taskArns.every(id=>typeof id==='string'&&id.startsWith(ecsPrefix(b)+'task/'+b.cluster+'/')))return 'unknown';
    const response=object(await call(b,input.signal,['ecs','describe-tasks','--cluster',clusterArn(b),'--tasks',...ids.taskArns as string[]]));
    const tasks=list(response.tasks);
    if(list(response.failures??[]).length||tasks.length!==t.replicas||!sameSet(tasks.map(v=>v.taskArn),ids.taskArns as string[])||tasks.some(v=>{
     const containers=list(v.containers);
     return v.clusterArn!==clusterArn(b)||v.taskDefinitionArn!==arn||v.lastStatus!=='RUNNING'||v.healthStatus!=='HEALTHY'||containers.filter(c=>c.name===t.name&&c.imageDigest==='sha256:'+t.digest&&c.lastStatus==='RUNNING'&&c.healthStatus==='HEALTHY').length!==1;
    }))return 'unknown';
    if(!await host.probe({...input,hostname:b.discoveryName,port:t.port,path:t.healthPath})||!await allowed(input))return 'unknown';
    const after=await service(b,t,input.signal);
    return after.taskDefinition===arn&&after.runningCount===t.replicas&&after.desiredCount===t.replicas&&!input.signal.aborted?'verified':'unknown';
   }catch{return 'unknown';}
  }
 };
}
