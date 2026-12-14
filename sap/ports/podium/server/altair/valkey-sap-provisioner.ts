import type { KubernetesRunner } from '@saplings/infra';
import type { ValkeyOperatorPort } from './valkey-provisioner.js';
import { provisionerNamespace, verifyProvisionerNamespace } from './provisioner-identity.js';
import { object } from '../input.js';
type Target=Parameters<ValkeyOperatorPort['inspect']>[0];
type Profile={operatorVersion:string;storageClass:string;engineVersion:string;issuer:string};
type Host={
 runner:KubernetesRunner;
 /** Independently verifies actual installed operator version, dedicated namespace, approved
  * image/chart and storage class, issuer/SAN coverage and network policy. */
 profile(target:Target,signal:AbortSignal):Promise<Profile|null>;
 /** Verify operator reconciliation, live owned pod count, binding-secret provenance,
  * TLS/authenticated PING and primary/replica topology using native clients. */
 verifyReady(target:Target,resource:Record<string,unknown>,signal:AbortSignal):Promise<boolean>;
};
const dns=/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const operator='valkey:sap@0.1.14';
const resource='valkeys.cache.cs.sap.com';
function contains(actual:unknown,expected:unknown):boolean{
 if(Array.isArray(expected))return Array.isArray(actual)&&actual.length===expected.length&&expected.every((v,i)=>contains(actual[i],v));
 if(expected!==null&&typeof expected==='object')return !!actual&&typeof actual==='object'&&!Array.isArray(actual)&&Object.entries(expected).every(([k,v])=>contains((actual as Record<string,unknown>)[k],v));
 return Object.is(actual,expected);
}
/** Concrete create-only SAP Valkey v1alpha1 port. No secret reads or application credential
 * issuance here. Compatibility profile is opt-in; the host must verify it before use. */
export function createSapValkeyOperator(host:Host):ValkeyOperatorPort{
 async function desired(t:Target,signal:AbortSignal){
  if(signal.aborted||t.operator!==operator||t.namespace!==provisionerNamespace(t.scope)||
   !dns.test(t.name)||!/^[a-f0-9]{32}$/.test(t.identity)||![1,2,3].includes(t.replicas)||!Number.isSafeInteger(t.storageGiB)||t.storageGiB<1||t.storageGiB>200)return null;
  if(!await verifyProvisionerNamespace(host.runner,{scope:t.scope,context:t.context,namespaceUid:t.namespaceUid},t.namespace)||signal.aborted)return null;
  const p=await host.profile(t,signal);
  if(!p||p.operatorVersion!=='0.1.14'||!dns.test(p.storageClass)||!dns.test(p.issuer)||!/^\d+\.\d+\.\d+$/.test(p.engineVersion)||signal.aborted)return null;
  const labels={'app.kubernetes.io/managed-by':'podium','saplings.io/operation':t.identity};
  return {apiVersion:'cache.cs.sap.com/v1alpha1',kind:'Valkey',metadata:{namespace:t.namespace,name:t.name,labels},
   spec:{version:p.engineVersion,replicas:t.replicas,sentinel:{enabled:t.replicas===3},tls:{enabled:true,certManager:{issuer:{kind:'Issuer',name:p.issuer}}},
    persistence:{enabled:true,storageClass:p.storageClass,size:t.storageGiB+'Gi'},binding:{secretName:'pd-'+t.identity+'-binding'},podLabels:labels}};
 }
 const args=(t:Target)=>['--context',t.context,'--namespace',t.namespace];
 async function get(t:Target){const r=await host.runner([...args(t),'get',resource,t.name,'--ignore-not-found','-o','json']);return r.stdout.trim()?object(JSON.parse(r.stdout)):null;}
 async function same(t:Target,manifest:NonNullable<Awaited<ReturnType<typeof desired>>>,signal:AbortSignal){return JSON.stringify(await desired(t,signal))===JSON.stringify(manifest)&&!signal.aborted;}
 function owned(v:Record<string,unknown>,manifest:NonNullable<Awaited<ReturnType<typeof desired>>>){
  if(!contains(v,manifest))return false;
  const s=object(v.spec);
  // Do not adopt resources with arbitrary extra command-line flags, environment or sidecars.
  return ['extraFlags','extraEnvVars','sidecars'].every(k=>s[k]===undefined||Array.isArray(s[k])&&(s[k] as unknown[]).length===0);
 }
 return {operator,
  async inspect(t,signal){
   try{
    const manifest=await desired(t,signal);if(!manifest)return 'unknown';
    const v=await get(t);if(signal.aborted)return 'unknown';if(!v)return 'absent';
    if(!owned(v,manifest))return 'foreign';
    return await host.verifyReady(t,v,signal)&&await same(t,manifest,signal)?'owned-ready':'owned-pending';
   }catch{return 'unknown';}
  },
  async create(t,signal){
   const manifest=await desired(t,signal);if(!manifest||await get(t)||signal.aborted)throw Error('Valkey create denied.');
   await host.runner([...args(t),'create','--dry-run=server','-f','-'],JSON.stringify(manifest));
   if(!await same(t,manifest,signal)||await get(t)||signal.aborted)throw Error('Valkey create binding changed.');
   await host.runner([...args(t),'create','-f','-'],JSON.stringify(manifest));
  },
  async nativePing(t,signal){
   try{const manifest=await desired(t,signal);if(!manifest)return false;const v=await get(t);
    return !!v&&owned(v,manifest)&&await host.verifyReady(t,v,signal)&&await same(t,manifest,signal);
   }catch{return false;}
  }
 };
}
