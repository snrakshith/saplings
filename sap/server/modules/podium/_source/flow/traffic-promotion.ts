import type {RuntimeOperation,RuntimeScope} from '../../shared/runtime-operations.js';
export type TrafficSelection={revision:number;operationId:string;previousOperationId:string|null};
export type TrafficPromotionPort={
 get(scope:RuntimeScope,service:string):Promise<TrafficSelection|null>;
 authorize(scope:RuntimeScope,target:RuntimeOperation,actor:string):Promise<boolean>;
 observeHealthy(scope:RuntimeScope,target:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 /** Atomic durable compare-and-set; provider routing and verification are separate. */
 select(scope:RuntimeScope,service:string,expected:number,target:string,previous:string|null):Promise<boolean>;
};
/** Prepare an exact scoped traffic selection, never infer health from journal success. */
export async function promoteTraffic(port:TrafficPromotionPort,scope:RuntimeScope,target:RuntimeOperation,actor:string,expected:number,signal:AbortSignal){
 if(target.plan.kind!=='container'||target.status!=='succeeded'||target.requestedBy===actor||!actor||!Number.isSafeInteger(expected)||expected<0||signal.aborted||!await port.authorize(scope,target,actor))throw Error('Traffic selection denied.');
 const current=await port.get(scope,target.plan.name);
 if((current?.revision??0)!==expected)throw Error('Traffic revision conflict.');
 if(current?.operationId===target.id)return current;
 if(!await port.observeHealthy(scope,target,signal)||signal.aborted||!await port.authorize(scope,target,actor)||signal.aborted)throw Error('Traffic health or authorization unavailable.');
 if(!await port.select(scope,target.plan.name,expected,target.id,current?.operationId??null))throw Error('Traffic revision conflict.');
 return {revision:expected+1,operationId:target.id,previousOperationId:current?.operationId??null};
}
