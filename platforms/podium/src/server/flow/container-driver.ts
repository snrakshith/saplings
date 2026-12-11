import { createHash } from 'node:crypto';
import { validateWorkload, type DeploymentProvider, type DeploymentTarget, type WorkloadInput } from '@saplings/infra';
import type { RuntimeDriver } from '../delivery/runtime-worker.js';
import type { RuntimeScope, RuntimeOperation } from '../../shared/runtime-operations.js';
import { scopedNamespace } from '../delivery/runtime-plans.js';

type Dispatch = { scope:RuntimeScope; operation:RuntimeOperation; target:DeploymentTarget; workload:WorkloadInput; binding:string; fence:string; signal:AbortSignal };
/** Host-owned binding and authorization. The dispatch guard must durably claim the operation
 * and verify the current worker fence before invoking apply. Never trust browser bindings. */
export interface ContainerHost {
 authorize(scope:RuntimeScope,operation:RuntimeOperation):Promise<boolean>;
 provider:DeploymentProvider;
 /** Explicitly acknowledge renderer's actual fixed requests/limits; never infer from the requested intent. */
 acceptResourceProfile(input:{scope:RuntimeScope;operation:RuntimeOperation;requests:{cpu:string;memory:string};limits:{cpu:string;memory:string}}):Promise<boolean>;
 dispatch(input:Dispatch, apply:()=>Promise<void>):Promise<'submitted'|'rejected-before-write'|'unknown'>;
}
function desired(scope:RuntimeScope,operation:RuntimeOperation){
 const p=operation.plan;
 if(p.kind!=='container'||p.spec.target!=='eks'||scope.environment==='test')return null;
 // The current generic infra renderer uses its fixed resource profile (100m/128Mi requests, 1 CPU/512Mi limits) and replica count. Default plan sizes are intent only; the host must explicitly approve this profile. Fail closed
 // rather than silently claiming custom sizes or autoscaling have been applied.
 if(p.spec.cpu!==512||p.spec.memoryMiB!==1024||p.spec.maxReplicas!==p.spec.replicas)return null;
 if(!['development','staging','production'].includes(scope.environment))return null;
 const environment=scope.environment as 'development'|'staging'|'production';
 const target:DeploymentTarget={project:scope.projectId,namespace:scopedNamespace(scope),name:p.name,environment};
 const workload=validateWorkload({name:p.name,namespace:target.namespace,environment,image:p.spec.image,port:p.spec.port,healthPath:p.spec.healthPath,replicas:p.spec.replicas,restrictIngress:true});
 return {target,workload};
}
/** Reuse the existing Kubernetes provider; actual host configuration is opt-in.
 * Binding identity must be stable across apply and observation. No automatic retries. */
export function createEksRuntimeDriver(host:ContainerHost):RuntimeDriver {
 const bindings=new Map<string,string>();
 const profile=(scope:RuntimeScope,operation:RuntimeOperation)=>host.acceptResourceProfile({scope,operation,requests:{cpu:'100m',memory:'128Mi'},limits:{cpu:'1',memory:'512Mi'}});
 const key=(scope:RuntimeScope,op:RuntimeOperation)=>createHash('sha256').update(JSON.stringify([scope.projectId,scope.tenantId,scope.environment,op.id])).digest('hex');
 return {
  async authorize(scope,operation){return desired(scope,operation)!==null&&!!host.provider.bindingIdentity&&await profile(scope,operation)&&await host.authorize(scope,operation);},
  async execute({scope,operation,fence,signal}){
   const d=desired(scope,operation);
   if(!d||signal.aborted||!host.provider.bindingIdentity||!await profile(scope,operation)||!await host.authorize(scope,operation))return 'rejected-before-write';
   const binding=await host.provider.bindingIdentity(d.target);
   if(!binding)return 'rejected-before-write';
   await host.provider.validate(d.target,d.workload);
   if(signal.aborted||!await host.authorize(scope,operation)||await host.provider.bindingIdentity(d.target)!==binding)return 'rejected-before-write';
   const k=key(scope,operation);
   if(bindings.size>=1000)return 'rejected-before-write';
   const result=await host.dispatch({scope,operation,...d,binding,fence,signal},async()=>{
    if(signal.aborted||!await profile(scope,operation)||!await host.authorize(scope,operation)||await host.provider.bindingIdentity!(d.target)!==binding)throw Error('Dispatch authorization or binding changed.');
    await host.provider.apply(d.target,d.workload,k,binding);
   });
   if(result==='submitted')bindings.set(k,binding);
   return result;
  },
  async observe({scope,operation,signal}){
   const d=desired(scope,operation),k=key(scope,operation),binding=bindings.get(k);
   bindings.delete(k);
   if(!d||!binding||signal.aborted||!host.provider.bindingIdentity||await host.provider.bindingIdentity(d.target)!==binding||!await host.authorize(scope,operation))return 'unknown';
   return await host.provider.matches(d.target,d.workload)&&!signal.aborted?'verified':'unknown';
  }
 };
}
