import {deliveryDiagnosticCodes,type DeliveryDiagnosticCode,type DeliveryOperationDiagnostics,type RuntimeScope,type RuntimeOperation} from '@saplings/types/delivery';
export type DeliveryDiagnosticsReader=(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal)=>Promise<unknown>;
const empty=(state:'unknown'|'unavailable'):DeliveryOperationDiagnostics=>({state,mode:null,observedAt:null,events:[]});
const obj=(value:unknown):Record<string,unknown>=>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid diagnostic envelope.');return value as Record<string,unknown>;};
/** Read bounded, typed, safe diagnostic codes only. Never return raw provider/runner output. */
export async function readDeliveryDiagnostics(reader:DeliveryDiagnosticsReader|undefined,scope:RuntimeScope,operation:RuntimeOperation,timeoutMs=5000):Promise<DeliveryOperationDiagnostics>{
 if(!reader||operation.status==='proposed'||operation.status==='approved')return empty('unavailable');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>5000)throw Error('Invalid diagnostic timeout.');
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([Promise.resolve().then(()=>reader({projectId:scope.projectId,tenantId:scope.tenantId,environment:scope.environment},operation,controller.signal)),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Diagnostics timeout.'));},timeoutMs);})]);
  const raw=obj(result),bound=obj(raw.scope),at=raw.observedAt,mode=raw.mode,now=Date.now();
  if(controller.signal.aborted||bound.projectId!==scope.projectId||bound.tenantId!==scope.tenantId||bound.environment!==scope.environment||raw.operationId!==operation.id||raw.revision!==operation.revision||
  (mode!=='live'&&mode!=='fixture')||(mode==='fixture'&&!['development','test'].includes(scope.environment))||typeof at!=='number'||!Number.isSafeInteger(at)||at>now||at<now-60000||
  !Array.isArray(raw.events)||raw.events.length>200)throw Error('Invalid diagnostic envelope.');
  let previous=0;
  const events=raw.events.map(entry=>{
   const row=obj(entry),sequence=row.sequence,time=row.at,code=row.code;
   if(typeof sequence!=='number'||!Number.isSafeInteger(sequence)||sequence<=previous||typeof time!=='number'||!Number.isSafeInteger(time)||time<operation.createdAt||time>at||typeof code!=='string'||!deliveryDiagnosticCodes.includes(code as DeliveryDiagnosticCode))throw Error('Invalid diagnostic event.');
   previous=sequence;return {sequence,at:time,code:code as DeliveryDiagnosticCode};
  });
  return {state:'available',mode,observedAt:at,events};
 }catch{return empty('unknown');}
 finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}
