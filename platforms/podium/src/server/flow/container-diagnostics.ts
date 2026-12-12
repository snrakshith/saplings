import {deliveryDiagnosticCodes,type DeliveryDiagnosticCode} from '@saplings/types/delivery';
import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {RuntimeDriver} from '../delivery/runtime-worker.js';
import type {DeliveryDiagnosticsReader} from '../delivery/provider-diagnostics.js';

export type ContainerDiagnosticDriver=RuntimeDriver&{readDiagnostics:DeliveryDiagnosticsReader};
export type ContainerLogLine={message:string;at?:number};
/** The application log is untrusted. Only recognized codes and bounded timestamps cross the API.
 * Log events are informational, not readiness or qualification evidence. */
export function projectContainerDiagnostics(scope:RuntimeScope,operation:RuntimeOperation,lines:readonly ContainerLogLine[],now=Date.now()){
 if(operation.plan.kind!=='container'||!Number.isSafeInteger(now)||lines.length>200)throw Error('Invalid container diagnostic input.');
 const events:{at:number;code:DeliveryDiagnosticCode}[]=[];
 for(const line of lines){
  if(typeof line.message!=='string'||line.message.length>4096)continue;
  try{
   const value=JSON.parse(line.message);
   if(!value||typeof value!=='object'||Array.isArray(value))continue;
   const at=line.at??value.at,code=value.code;
   if(typeof at!=='number'||!Number.isSafeInteger(at)||at<operation.createdAt||at>now||
    typeof code!=='string'||!deliveryDiagnosticCodes.includes(code as DeliveryDiagnosticCode))continue;
   events.push({at,code:code as DeliveryDiagnosticCode});
  }catch{/* Raw application logs are never forwarded. */}
 }
 events.sort((a,b)=>a.at-b.at);
 return {scope:{...scope},operationId:operation.id,revision:operation.revision,observedAt:now,mode:'live' as const,
  events:events.map((event,index)=>({sequence:index+1,...event}))};
}
