import { createObservability } from '@saplings/observability';
import type { RuntimeDomain,RuntimeStatus } from '../../shared/runtime-operations.js';
const telemetry=createObservability({serviceName:'podium-delivery'});
const operations=telemetry.meter.createCounter('podium.delivery.operations');
const durations=telemetry.meter.createHistogram('podium.delivery.operation.duration',{unit:'ms'});
/** Fixed enums only. No scope identifiers, secret references, provider errors or raw output. */
export async function recordRuntimeOutcome(domain:RuntimeDomain,status:RuntimeStatus,elapsed:number){
 const attributes={domain,status};
 operations.add(1,attributes);
 durations.record(Math.max(0,elapsed),attributes);
 await telemetry.log({level:status==='unknown'||status==='failed'?'warn':'info',event:'delivery.operation.settled',fields:attributes});
}
export function traceRuntimeOperation<T>(domain:RuntimeDomain,work:()=>Promise<T>){
 return telemetry.withSpan('delivery.operation',async span=>{span.setAttribute('delivery.domain',domain);return work();});
}
