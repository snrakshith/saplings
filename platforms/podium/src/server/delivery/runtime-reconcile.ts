import type {RuntimeRepository} from './runtime-repository.js';
import type {RuntimeDomain,RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
export interface RuntimeReconciliationHost {
 authorize(scope:RuntimeScope,operation:RuntimeOperation,actor:string):Promise<boolean>;
 observe(scope:RuntimeScope,operation:RuntimeOperation,signal:AbortSignal):Promise<'verified-success'|'verified-no-write'|'unknown'>;
}
/** Read-only evidence adapter. A failed outcome means definitive absence/no side effect,
 * not an unavailable provider. The caller never supplies an outcome. A late observer
 * cannot commit after timeout; a revision compare-and-set protects concurrent operators. */
export async function reconcileRuntimeOperation(store:RuntimeRepository,scope:RuntimeScope,domain:RuntimeDomain,operation:RuntimeOperation,actor:string,host:RuntimeReconciliationHost,timeoutMs=10000){
 if(operation.status!=='unknown'||operation.requestedBy===actor||!await host.authorize(scope,operation,actor))throw Error('Reconciliation denied.');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)throw Error('Invalid reconciliation timeout.');
 const current=await store.get(scope,domain,operation.id);
 if(!current||current.status!=='unknown'||current.revision!==operation.revision)return null;
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const timeout=new Promise<'unknown'>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve('unknown');},timeoutMs);});
  const observation=Promise.resolve().then(()=>host.observe(scope,current,controller.signal));
  const result=await Promise.race([observation,timeout]).catch(()=>'unknown' as const);
  if(controller.signal.aborted||(result!=='verified-success'&&result!=='verified-no-write')||!await host.authorize(scope,current,actor)||controller.signal.aborted)return null;
  return await store.reconcile(scope,domain,current.id,current.revision,actor,result==='verified-success'?'succeeded':'failed');
 }finally{if(timer!==undefined)clearTimeout(timer);controller.abort();}
}
