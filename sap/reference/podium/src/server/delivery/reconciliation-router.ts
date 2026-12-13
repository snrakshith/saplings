import type {RuntimeOperation,RuntimeScope} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from './runtime-worker.js';
import type {RuntimeReconciliationHost} from './runtime-reconcile.js';
import {runtimeProviderKey} from './runtime-provider-key.js';
export type ReconciliationProfile=RuntimeReconciliationHost;
export type ReconciliationRouter={profile(operation:RuntimeOperation):ReconciliationProfile|undefined};
const supported=new Set(['container:eks','container:ecs','database:postgres','database:mongodb','database:valkey','database:kafka','mobile:native','mobile:ota','backup','restore','resize','rotate','delete','scheduled-job']);
/** Host-only allowlist. Unknown/missing profiles remain unknown; never use a fallback
 * provider, and do not expose a driver execution method through this registry. */
export function createReconciliationRouter(profiles:Readonly<Record<string,ReconciliationProfile>>):ReconciliationRouter{
 const entries=new Map<string,ReconciliationProfile>();
 for(const [key,value] of Object.entries(profiles)){
  if(!supported.has(key)||!value||typeof value.authorize!=='function'||typeof value.observe!=='function')throw Error('Invalid reconciliation profile.');
  entries.set(key,{authorize:value.authorize.bind(value),observe:value.observe.bind(value)});
 }
 return {profile(operation){return entries.get(runtimeProviderKey(operation));}};
}
/** A restart-safe, read-only driver observer (e.g. MongoDB create or CNPG resize)
 * may prove success only. Never infer no-write from an unavailable or negative read.
 * The operator authorization must be separate from the original worker permission. */
export function readOnlyDriverProfile(driver:Pick<RuntimeDriver,'observe'>,authorize:(scope:RuntimeScope,operation:RuntimeOperation,actor:string)=>Promise<boolean>):ReconciliationProfile{
 return {authorize,async observe(scope,operation,signal){
  if(signal.aborted)return 'unknown';
  return await driver.observe({scope,operation,signal})==='verified'&&!signal.aborted?'verified-success':'unknown';
 }};
}
