import type { KubernetesRunner } from '@saplings/infra';
import type { RuntimeDriver } from '../delivery/runtime-worker.js';
import type { RuntimeScope, RuntimeOperation } from '../../shared/runtime-operations.js';
import { provisionerBindings, provisionerNamespace, provisionerOperationIdentity, verifyProvisionerNamespace, type ProvisionerBinding } from './provisioner-identity.js';
import { object } from '../input.js';

type Work = Parameters<RuntimeDriver['execute']>[0];
type Profile = { cluster: string; operatorVersion: string };
type Host = {
 bindings: readonly ProvisionerBinding[]; runner: KubernetesRunner;
 authorize(scope: RuntimeScope, operation: RuntimeOperation): Promise<boolean>;
 /** Host must verify the installed version, namespace-local cluster, brokers, topic/user operators,
  * TLS-only listener, default-deny ACLs, network policy and exclusive cluster ownership. */
 profile(scope: RuntimeScope, operation: RuntimeOperation, signal: AbortSignal): Promise<Profile | null>;
 dispatch(input: Work, write: () => Promise<void>): Promise<'submitted' | 'rejected-before-write' | 'unknown'>;
 /** Independent native TLS/authentication, exact topic metadata, principal ACL and forbidden-topic checks. */
 verifyNative(scope: RuntimeScope, operation: RuntimeOperation, target: {cluster:string;topic:string;principal:string;group:string}, signal: AbortSignal): Promise<boolean>;
};
const namePattern = /^[a-z][a-z0-9-]{0,39}$/;
const bounded = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi;
const supported = (op: RuntimeOperation) => op.plan.kind === 'database' && op.plan.spec.engine === 'kafka';
function matches(actual: unknown, expected: unknown): boolean {
 if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((v,i) => matches(actual[i],v));
 if (expected !== null && typeof expected === 'object') return !!actual && typeof actual === 'object' && !Array.isArray(actual) &&
  Object.entries(expected).every(([k,v]) => matches((actual as Record<string,unknown>)[k],v));
 return Object.is(actual,expected);
}
/** Create-only Strimzi v1beta2 adapter. Schema reviewed against 0.45.0 docs, not a claim of deployed compatibility.
 * A half-created topic/user pair is unknown: never auto-retry, adopt, patch or delete.
 */
export function createKafkaProvisioner(host: Host): RuntimeDriver {
 const registry = provisionerBindings(host.bindings);
 async function target(scope: RuntimeScope, op: RuntimeOperation, signal: AbortSignal) {
  const b=registry.get(scope), s=op.plan.spec;
  if (!b || !supported(op) || !namePattern.test(op.plan.name) || !['dev','standard','critical'].includes(String(s.plan)) ||
      !bounded(s.partitions,1,12) || !bounded(s.replicas,1,3) || !bounded(s.retentionHours,1,720) ||
      signal.aborted || !await host.authorize(scope,op)) return null;
  const p=await host.profile(scope,op,signal);
  if (!p || p.operatorVersion !== '0.45.0' || !namePattern.test(p.cluster) || signal.aborted) return null;
  const ns=provisionerNamespace(scope), identity=provisionerOperationIdentity(scope,op.id);
  // Derived globally unique names; never grant a caller-selected wildcard or shared consumer group.
  const topic='pd-'+identity, principal=topic+'-user', group=topic+'-group';
  const labels={'app.kubernetes.io/managed-by':'podium','saplings.io/operation':identity,'strimzi.io/cluster':p.cluster};
  const apiVersion='kafka.strimzi.io/v1beta2';
  const manifests=[
   {apiVersion,kind:'KafkaTopic',metadata:{namespace:ns,name:topic,labels},spec:{topicName:topic,partitions:s.partitions,replicas:s.replicas,config:{'retention.ms':s.retentionHours*3600000}}},
   {apiVersion,kind:'KafkaUser',metadata:{namespace:ns,name:principal,labels},spec:{authentication:{type:'tls'},authorization:{type:'simple',acls:[
    {resource:{type:'topic',name:topic,patternType:'literal'},operations:['Read','Write','Describe'],host:'*'},
    {resource:{type:'group',name:group,patternType:'literal'},operations:['Read'],host:'*'}
   ]}}}
  ];
  return {b,ns,cluster:p.cluster,topic,principal,group,manifests,args:['--context',b.context,'--namespace',ns]};
 }
 type Target=NonNullable<Awaited<ReturnType<typeof target>>>;
 const kinds=['kafkatopics.kafka.strimzi.io','kafkausers.kafka.strimzi.io'] as const;
 async function read(t:Target,i:number) {
  const result=await host.runner([...t.args,'get',kinds[i]!,t.manifests[i]!.metadata.name,'--ignore-not-found','-o','json']);
  return result.stdout.trim()?object(JSON.parse(result.stdout)):null;
 }
 async function current(t:Target,scope:RuntimeScope,op:RuntimeOperation,signal:AbortSignal) {
  const next=await target(scope,op,signal);
  return !!next && JSON.stringify(next.manifests)===JSON.stringify(t.manifests) &&
   await verifyProvisionerNamespace(host.runner,t.b,t.ns) && !signal.aborted;
 }
 function owned(t:Target,i:number,v:Record<string,unknown>|null) {
  if (!v) return false;
  const desired=t.manifests[i]!;
  // Match exact security-relevant spec, including the ACL set. No additional spec keys accepted for users.
  if (!matches(v,desired)) return false;
  return i!==1 || Object.keys(object(v.spec)).every(k=>['authentication','authorization'].includes(k)) &&
   Object.keys(object(object(v.spec).authentication)).every(k=>k==='type') &&
   Object.keys(object(object(v.spec).authorization)).every(k=>['type','acls'].includes(k));
 }
 function ready(v:Record<string,unknown>) {
  const status=object(v.status??{}), metadata=object(v.metadata);
  return Number.isSafeInteger(metadata.generation) && status.observedGeneration===metadata.generation &&
   Array.isArray(status.conditions) && status.conditions.some(c=>c?.type==='Ready'&&c?.status==='True');
 }
 return {
  async authorize(scope,op) {return supported(op)&&!!registry.get(scope)&&await host.authorize(scope,op);},
  async execute(input) {
   const {scope,operation:op,signal}=input;
   const t=await target(scope,op,signal);
   if (!t || op.status!=='running' || !await current(t,scope,op,signal)) return 'rejected-before-write';
   const before=await Promise.all([read(t,0),read(t,1)]);
   if (before.some(Boolean)) return before.every((v,i)=>owned(t,i,v))?'submitted':
    before.some((v,i)=>v&&!owned(t,i,v))?'rejected-before-write':'unknown';
   for (const manifest of t.manifests) await host.runner([...t.args,'create','--dry-run=server','-f','-'],JSON.stringify(manifest));
   if (!await current(t,scope,op,signal)) return 'rejected-before-write';
   return host.dispatch(input,async()=>{
    for (let i=0;i<t.manifests.length;i++) {
     if (!await current(t,scope,op,signal) || await read(t,i) || signal.aborted) throw Error('Kafka dispatch target changed.');
     if (i===1 && !owned(t,0,await read(t,0))) throw Error('Kafka topic ownership changed.');
     if (signal.aborted) throw Error('Kafka dispatch aborted.');
     await host.runner([...t.args,'create','-f','-'],JSON.stringify(t.manifests[i]));
    }
   });
  },
  async observe({scope,operation:op,signal}) {
   try {
    const t=await target(scope,op,signal);
    if (!t || !await current(t,scope,op,signal)) return 'unknown';
    const verify=async()=>{const rows=await Promise.all([read(t,0),read(t,1)]);return rows.every((v,i)=>!!v&&owned(t,i,v)&&ready(v));};
    if (!await verify() || !await host.verifyNative(scope,op,{cluster:t.cluster,topic:t.topic,principal:t.principal,group:t.group},signal)) return 'unknown';
    return await current(t,scope,op,signal)&&await verify()&&!signal.aborted?'verified':'unknown';
   } catch {return 'unknown';}
  }
 };
}
