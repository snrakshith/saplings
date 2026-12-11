import type {RuntimeRepository} from './runtime-repository.js';
import type {RuntimeDomain,RuntimeScope,RuntimeOperation} from '../../shared/runtime-operations.js';
/** Read-only evidence adapter. A failed outcome means definitive absence/no side effect,
 * not an unavailable provider. Never expose this function as an unverified browser mutation. */
export async function reconcileRuntimeOperation(store:RuntimeRepository,scope:RuntimeScope,domain:RuntimeDomain,operation:RuntimeOperation,actor:string,host:{
 authorize(scope:RuntimeScope,operation:RuntimeOperation,actor:string):Promise<boolean>;
 observe(scope:RuntimeScope,operation:RuntimeOperation):Promise<'verified-success'|'verified-no-write'|'unknown'>;
}){
 if(operation.status!=='unknown'||operation.requestedBy===actor||!await host.authorize(scope,operation,actor))throw Error('Reconciliation denied.');
 // Reload current persisted operation; only a trusted observer may settle an unknown write.
 const current=(await store.list(scope,domain)).find(x=>x.id===operation.id);
 if(!current||current.status!=='unknown'||current.revision!==operation.revision)return null;
 const result=await host.observe(scope,current);
 if(result==='unknown'||!await host.authorize(scope,current,actor))return null;
 return store.reconcile(scope,domain,current.id,current.revision,actor,result==='verified-success'?'succeeded':'failed');
}
