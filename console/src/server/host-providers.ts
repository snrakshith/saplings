import { hostJson } from './host-json.js';
import { createBoundTenantRuntime, type TenantRuntimeTarget } from './runtime-tenant.js';
import { createAwsInventoryReader, type AwsScope, type AwsReader } from './infrastructure-batch8.js';

type Settings<T> = {endpoint:string; bindings:T[]};
function settings<T>(value: unknown): Settings<T> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid host provider settings');
  const data=value as Settings<T>;
  if (Object.keys(data).length!==2 || typeof data.endpoint!=='string' || !Array.isArray(data.bindings) ||
      !data.bindings.length || data.bindings.length>100) throw Error('Invalid host provider bindings');
  return data;
}
export function hostTenantRuntime(value:unknown, token:string, send=fetch) {
  const config=settings<TenantRuntimeTarget>(value), request=hostJson(config.endpoint,token,send);
  return createBoundTenantRuntime(config.bindings,(target,actor,operation,signal)=>request({target,actor,operation},signal));
}
export function hostAwsInventory(value:unknown, token:string, send=fetch) {
  const config=settings<AwsScope>(value), request=hostJson(config.endpoint,token,send);
  const scopes=config.bindings.map(s=>({account:s.account,region:s.region}));
  if(new Set(scopes.map(s=>JSON.stringify(s))).size!==scopes.length) throw Error('Duplicate AWS scope');
  const read=createAwsInventoryReader(scopes,async(scope,service,limit,cursor)=>{
    const data=await request({scope,service,limit,cursor});
    if(!data || typeof data!=='object' || Array.isArray(data)) throw Error('Invalid AWS response');
    return data as Awaited<ReturnType<AwsReader>>;
  });
  return {scopes:()=>structuredClone(scopes),read};
}
