import {createWorkloadPlan,type KubernetesRunner} from '@saplings/infra';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import {provisionerBindings,verifyProvisionerNamespace,type ProvisionerBinding} from '../altair/provisioner-identity.js';
import {object} from '../input.js';
import {projectContainerDiagnostics,type ContainerDiagnosticDriver} from './container-diagnostics.js';
import {containerRuntimeProfile,eksAutoscalingPolicy} from './container-runtime-profile.js';
import {fixedContainerTarget,containerContains,type ContainerTarget} from './container-target.js';
type Input=Parameters<RuntimeDriver['execute']>[0];
type Read=Parameters<RuntimeDriver['observe']>[0];
type Resource={apiVersion:string;kind:string;metadata:{name:string;namespace:string;labels:Record<string,string>};spec:Record<string,unknown>};
type Host={
 bindings:readonly ProvisionerBinding[];runner:KubernetesRunner;
 /** Opt in only after metrics-server, max-replica quota and HPA ownership qualification. */
 autoscaling?:{cpuTargetPercent:number};
 authorize(scope:RuntimeScope,op:RuntimeOperation):Promise<boolean>;
 /** Review namespace policy, image admission, Kubernetes identity and requested resource budget. */
 qualify(scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 dispatch(input:Input,write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 /** Execute a bounded, no-redirect HTTP health check from the dedicated network. */
 probe(input:Read & {hostname:string;port:number;path:string}):Promise<boolean>;
};
const arr=(v:unknown):Record<string,unknown>[]=>{if(!Array.isArray(v)||v.length>500)throw Error('Invalid Kubernetes observation.');return v.map(object);};
/** Exact endpoint evidence, distinct from Kubernetes accepting a Service manifest. */
export function verifyEksServiceEndpoints(raw:unknown,t:Pick<ContainerTarget,'namespace'|'name'|'replicas'|'port'>,serviceUid:string){
 try{
  const list=arr(object(raw).items),pods=new Set<string>(),addresses=new Set<string>();
  if(!serviceUid||!list.length)return false;
  for(const slice of list){
   const m=object(slice.metadata),labels=object(m.labels);
   if(slice.kind!=='EndpointSlice'||m.namespace!==t.namespace||labels['kubernetes.io/service-name']!==t.name||
    !arr(m.ownerReferences).some(r=>r.kind==='Service'&&r.name===t.name&&r.uid===serviceUid)||
    !arr(slice.ports).some(p=>p.name==='http'&&p.port===t.port&&p.protocol==='TCP'))return false;
   for(const ep of arr(slice.endpoints)){
    const conditions=object(ep.conditions),ref=object(ep.targetRef);
    if(conditions.ready!==true||conditions.terminating===true||ref.kind!=='Pod'||ref.namespace!==t.namespace||typeof ref.uid!=='string'||!ref.uid||pods.has(ref.uid)||!Array.isArray(ep.addresses)||ep.addresses.length!==1||typeof ep.addresses[0]!=='string'||!ep.addresses[0]||addresses.has(ep.addresses[0]))return false;
    pods.add(ref.uid);addresses.add(ep.addresses[0]);
   }
  }
  return pods.size===t.replicas;
 }catch{return false;}
}
/** Create-only owned workload profile. Reuse the shared infrastructure renderer.
 * Any foreign/existing revision or partial create is held for independent reconciliation,
 * never overwritten. Subsequent traffic promotion/update is a separate capability. */
export function createQualifiedEksRuntimeDriver(host:Host):ContainerDiagnosticDriver{
 const bindings=provisionerBindings(host.bindings);
 const scaling=host.autoscaling?{...host.autoscaling}:null;
 if(scaling&&(!Number.isSafeInteger(scaling.cpuTargetPercent)||scaling.cpuTargetPercent<30||scaling.cpuTargetPercent>90))throw Error('Invalid EKS autoscaling configuration.');
 function target(input:Read){
  const t=fixedContainerTarget(input.scope,input.operation,'eks',!!scaling),b=t&&bindings.get(input.scope);
  if(!t||!b)return null;
  const plan=createWorkloadPlan({name:t.name,namespace:t.namespace,environment:input.scope.environment,image:t.image,port:t.port,healthPath:t.healthPath,replicas:t.replicas,restrictIngress:true,resources:{cpuMillis:t.cpu*1000/1024,memoryMiB:t.memoryMiB}});
  const resources=(JSON.parse(plan.files[0]!.content).items as Resource[]).map(r=>{
   r.metadata.labels={...r.metadata.labels,'app.kubernetes.io/managed-by':'podium','saplings.io/flow-resource':t.resourceIdentity,'saplings.io/flow-operation':t.operationIdentity};
   return r;
  });
  const profile=containerRuntimeProfile(t);
  if(profile){
   const deployment=resources.find(r=>r.kind==='Deployment')!;
   const pod=object(object(deployment.spec.template).spec);
   const container=arr(pod.containers)[0]!;
   container.env=profile.environment;container.startupProbe=profile.startupProbe;
  }
  const dynamic=t.maxReplicas>t.replicas;
  if(dynamic&&scaling)resources.push(eksAutoscalingPolicy(t,scaling.cpuTargetPercent));
  return {t,b,resources,dynamic,args:['--context',b.context,'--namespace',t.namespace]};
 }
 type Target=NonNullable<ReturnType<typeof target>>;
 const identity=(d:Target)=>verifyProvisionerNamespace(host.runner,d.b,d.t.namespace);
 const allowed=async(i:Read)=>!i.signal.aborted&&await host.authorize(i.scope,i.operation)&&await host.qualify(i.scope,i.operation,i.signal)&&!i.signal.aborted;
 async function inspect(d:Target){
  const out=[];
  for(const r of d.resources){
   const response=await host.runner([...d.args,'get',r.kind.toLowerCase(),r.metadata.name,'--ignore-not-found','-o','json']);
   out.push(response.stdout.trim()?object(JSON.parse(response.stdout)):null);
  }
  return out;
 }
 const matches=(d:Target,observed:(Record<string,unknown>|null)[])=>d.resources.every((r,i)=>{
  const actual=observed[i];if(!actual)return false;
  if(d.dynamic&&r.kind==='Deployment'){
   const {replicas:_replicas,...spec}=r.spec;
   const count=object(actual.spec).replicas;
   return typeof count==='number'&&Number.isSafeInteger(count)&&count>=d.t.replicas&&count<=d.t.maxReplicas&&containerContains(actual,{...r,spec});
  }
  return containerContains(actual,r);
 });
 return {
  async readDiagnostics(scope,operation,signal){
   const input={scope,operation,signal},d=target(input);
   if(!d||!await allowed(input)||!await identity(d))throw Error('Container diagnostics unavailable.');
   const observed=await inspect(d);
   if(!matches(d,observed))throw Error('Container diagnostics target mismatch.');
   const deployment=observed[d.resources.findIndex(r=>r.kind==='Deployment')]!;
   const uid=object(deployment.metadata).uid;
   if(typeof uid!=='string'||!uid)throw Error('Container diagnostic workload unavailable.');
   const selector='app.kubernetes.io/name='+d.t.name+',saplings.io/environment='+scope.environment;
   const rs=arr(object(JSON.parse((await host.runner([...d.args,'get','replicasets','-l',selector,'-o','json'])).stdout)).items);
   const owners=new Set(rs.filter(r=>{
    const m=object(r.metadata);
    return m.namespace===d.t.namespace&&typeof m.uid==='string'&&arr(m.ownerReferences??[]).some(o=>o.kind==='Deployment'&&o.uid===uid&&o.name===d.t.name&&o.controller===true);
   }).map(r=>String(object(r.metadata).uid)));
   const pods=arr(object(JSON.parse((await host.runner([...d.args,'get','pods','-l',selector,'-o','json'])).stdout)).items);
   function owned(p:Record<string,unknown>){
    const m=object(p.metadata),s=object(p.spec),status=object(p.status);
    return m.namespace===d!.t.namespace&&typeof m.uid==='string'&&typeof m.name==='string'&&/^[a-z0-9][a-z0-9.-]{0,252}$/.test(m.name)&&!m.deletionTimestamp&&status.phase==='Running'&&
     arr(m.ownerReferences??[]).some(o=>o.kind==='ReplicaSet'&&o.controller===true&&owners.has(String(o.uid)))&&
     arr(s.containers).some(c=>c.name===d!.t.name&&c.image===d!.t.image)&&arr(status.containerStatuses??[]).some(c=>c.name===d!.t.name&&typeof c.imageID==='string'&&c.imageID.endsWith('@sha256:'+d!.t.digest));
   }
   const pod=pods.filter(owned).sort((a,b)=>String(object(a.metadata).name).localeCompare(String(object(b.metadata).name)))[0];
   if(!pod||!await allowed(input)||!await identity(d))throw Error('Container diagnostic pod unavailable.');
   const name=String(object(pod.metadata).name),podUid=object(pod.metadata).uid;
   const logs=await host.runner([...d.args,'logs',name,'--container',d.t.name,'--tail=200','--limit-bytes=65536','--timestamps=true']);
   if(Buffer.byteLength(logs.stdout)>65536)throw Error('Container diagnostics exceed limit.');
   const current=object(JSON.parse((await host.runner([...d.args,'get','pod',name,'-o','json'])).stdout));
   const after=await inspect(d);
   if(!owned(current)||object(current.metadata).uid!==podUid||!matches(d,after)||object(after[d.resources.findIndex(r=>r.kind==='Deployment')]!.metadata).uid!==uid||
    !await allowed(input)||!await identity(d)||signal.aborted)throw Error('Container diagnostic pod changed.');
   const lines=logs.stdout.split(/\r?\n/).filter(Boolean).slice(-200).flatMap(line=>{
    // Kubernetes supplies the log timestamp; do not trust an application's embedded clock.
    const split=line.indexOf(' ');
    if(split<0)return [];
    const timestamp=line.slice(0,split);
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(timestamp))return [];
    const at=Date.parse(timestamp);
    return Number.isSafeInteger(at)?[{at,message:line.slice(split+1)}]:[];
   });
   return projectContainerDiagnostics(scope,operation,lines);
  },
  async authorize(scope,operation){return !!fixedContainerTarget(scope,operation,'eks',!!scaling)&&!!bindings.get(scope)&&await host.authorize(scope,operation);},
  async execute(input){
   const d=target(input);if(!d||!await allowed(input)||!await identity(d))return 'rejected-before-write';
   const before=await inspect(d);
   if(before.some(Boolean))return matches(d,before)?'submitted':'unknown';
   const manifest=JSON.stringify({apiVersion:'v1',kind:'List',items:d.resources});
   await host.runner([...d.args,'create','--dry-run=server','-f','-'],manifest);
   if(!await allowed(input)||!await identity(d)||input.signal.aborted)return 'rejected-before-write';
   return host.dispatch(input,async()=>{
    if(!await allowed(input)||!await identity(d)||(await inspect(d)).some(Boolean)||input.signal.aborted)throw Error('EKS target changed.');
    await host.runner([...d.args,'create','-f','-'],manifest);
   });
  },
  async observe(input){
   try{
    const d=target(input);if(!d||!await allowed(input)||!await identity(d))return 'unknown';
    const observed=await inspect(d);if(!matches(d,observed))return 'unknown';
    const deployment=observed[d.resources.findIndex(r=>r.kind==='Deployment')]!,service=observed[d.resources.findIndex(r=>r.kind==='Service')]!;
    const meta=object(deployment.metadata),status=object(deployment.status),sm=object(service.metadata),ss=object(service.spec);
    const replicas=Number(object(deployment.spec).replicas);
    if(d.dynamic){
     const hpa=observed[d.resources.findIndex(r=>r.kind==='HorizontalPodAutoscaler')]!;
     const hm=object(hpa.metadata),hs=object(hpa.status);
     if(typeof hm.generation!=='number'||hm.generation<1||hs.observedGeneration!==hm.generation||hs.currentReplicas!==replicas||hs.desiredReplicas!==replicas||!arr(hs.conditions??[]).some(c=>c.type==='ScalingActive'&&c.status==='True'))return 'unknown';
    }
    if(typeof meta.generation!=='number'||meta.generation<1||status.observedGeneration!==meta.generation||status.readyReplicas!==replicas||status.updatedReplicas!==replicas||status.availableReplicas!==replicas||
     !arr(status.conditions??[]).some(c=>c.type==='Available'&&c.status==='True')||arr(status.conditions??[]).some(c=>c.type==='ReplicaFailure'&&c.status==='True'||c.type==='Progressing'&&c.reason==='ProgressDeadlineExceeded')||
     typeof sm.uid!=='string'||!sm.uid||ss.type!=='ClusterIP'||typeof ss.clusterIP!=='string'||!ss.clusterIP||ss.clusterIP==='None')return 'unknown';
    const slices=await host.runner([...d.args,'get','endpointslices.discovery.k8s.io','-l','kubernetes.io/service-name='+d.t.name,'-o','json']);
    if(!verifyEksServiceEndpoints(JSON.parse(slices.stdout),{...d.t,replicas},sm.uid)||!await host.probe({...input,hostname:d.t.name+'.'+d.t.namespace+'.svc.cluster.local',port:d.t.port,path:d.t.healthPath})||!await allowed(input)||!await identity(d))return 'unknown';
    const after=await inspect(d);
    return matches(d,after)&&after.every((r,i)=>object(r!.metadata).uid===object(observed[i]!.metadata).uid&&object(r!.metadata).resourceVersion===object(observed[i]!.metadata).resourceVersion)&&!input.signal.aborted?'verified':'unknown';
   }catch{return 'unknown';}
  }
 };
}
