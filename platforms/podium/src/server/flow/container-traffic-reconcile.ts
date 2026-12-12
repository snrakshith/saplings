import type {RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
import type {TrafficSelection} from './traffic-promotion.js';
import type {TrafficSelectionStore} from './container-traffic-journal.js';

/** Trusted host dispatch serializes the physical route and claims the desired revision durably.
 * An ambiguous result must remain held; provider observation is independent of writes. */
export type TrafficRoutingPort={
 load(scope:RuntimeScope,id:string):Promise<RuntimeOperation>;
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 healthy(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 observe(scope:RuntimeScope,service:string,signal:AbortSignal):Promise<{operationId:string|null;version:string}>;
 dispatch(input:{scope:RuntimeScope;service:string;selection:TrafficSelection;signal:AbortSignal},write:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
 apply(input:{scope:RuntimeScope;service:string;selection:TrafficSelection;version:string;signal:AbortSignal}):Promise<void>;
};
const same=(a:TrafficSelection|null,b:TrafficSelection)=>a?.revision===b.revision&&a.operationId===b.operationId&&a.previousOperationId===b.previousOperationId;
/** Reconcile one desired revision; rollback is a fresh revision selecting the prior healthy release.
 * Never guess routing state from a journal or retry a provider write after an uncertain result. */
export async function reconcileContainerTraffic(store:TrafficSelectionStore,port:TrafficRoutingPort,scope:RuntimeScope,service:string,signal:AbortSignal){
 try{
  if(signal.aborted)return 'unknown';
  const selection=await store.get(scope,service);
  if(!selection)return 'unknown';
  const target=await port.load(scope,selection.operationId);
  const allowed=async()=>!signal.aborted&&target.id===selection.operationId&&target.plan.kind==='container'&&target.plan.name===service&&target.status==='succeeded'&&await port.authorize(scope,target)&&await port.healthy(scope,target,signal)&&same(await store.get(scope,service),selection)&&!signal.aborted;
  if(!await allowed())return 'unknown';
  const before=await port.observe(scope,service,signal);
  if(before.operationId===selection.operationId)return await allowed()?'verified':'unknown';
  if(before.operationId!==selection.previousOperationId||!before.version)return 'unknown';
  const outcome=await port.dispatch({scope,service,selection,signal},async()=>{
   if(!await allowed())throw Error('Traffic selection changed.');
   const current=await port.observe(scope,service,signal);
   if(current.operationId!==before.operationId||current.version!==before.version||!await allowed())throw Error('Provider route changed.');
   await port.apply({scope,service,selection,version:before.version,signal});
  });
  if(outcome!=='submitted'||!await allowed())return 'unknown';
  const after=await port.observe(scope,service,signal);
  return after.operationId===selection.operationId&&after.version!==before.version&&await allowed()?'verified':'unknown';
 }catch{return 'unknown';}
}
