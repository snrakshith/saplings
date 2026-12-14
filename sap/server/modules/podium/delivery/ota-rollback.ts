import type {RuntimeScope,RuntimeOperation} from '../../../../shared/podium/delivery/index.ts';
export type OtaSelection={revision:number;operationId:string};
export type OtaRollbackPort={
 get(scope:RuntimeScope,key:string):Promise<OtaSelection|null>;
 authorize(scope:RuntimeScope,target:RuntimeOperation,actor:string):Promise<boolean>;
 /** Verify exact signed manifest, persisted assets and app/channel/runtime binding. */
 verify(scope:RuntimeScope,target:RuntimeOperation,signal:AbortSignal):Promise<boolean>;
 select(scope:RuntimeScope,key:string,expected:number,targetId:string):Promise<boolean>;
};
export async function rollbackOta(port:OtaRollbackPort,scope:RuntimeScope,current:RuntimeOperation,target:RuntimeOperation,expected:number,actor:string,signal:AbortSignal){
 const s=target.plan.spec,c=current.plan.spec;
 const fields=['profileId','repository','platform','channel','runtimeVersion'] as const;
 if(current.id===target.id||current.plan.kind!=='mobile'||target.plan.kind!=='mobile'||current.status!=='succeeded'||target.status!=='succeeded'||s.framework!=='expo'||c.framework!=='expo'||s.releaseKind!=='ota'||c.releaseKind!=='ota'||!actor||actor===target.requestedBy||!Number.isSafeInteger(expected)||expected<1||fields.some(k=>typeof s[k]!=='string'||!s[k]||s[k]!==c[k])||signal.aborted||!await port.authorize(scope,target,actor))throw Error('OTA rollback denied.');
 const key=JSON.stringify(fields.map(k=>s[k]));
 const selected=await port.get(scope,key);
 if(!selected||selected.operationId!==current.id||selected.revision!==expected)throw Error('OTA selection conflict.');
 if(!await port.verify(scope,target,signal)||signal.aborted||!await port.authorize(scope,target,actor)||signal.aborted)throw Error('OTA evidence unavailable.');
 if(!await port.select(scope,key,expected,target.id))throw Error('OTA selection conflict.');
 return {revision:expected+1,operationId:target.id};
}
