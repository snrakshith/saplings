import type {OtaRolloutView,RuntimeOperation,RuntimeScope} from '@saplings/types/delivery';
/** Explicit trusted host seam; absent by default. The implementation must validate
 * publication evidence and atomically compare the selection revision. */
export interface OtaRolloutPort{
 view(scope:RuntimeScope,operation:RuntimeOperation):Promise<OtaRolloutView>;
 select(scope:RuntimeScope,operation:RuntimeOperation,actor:string,revision:number,percent:number,authorize:()=>Promise<void>):Promise<OtaRolloutView>;
}
export const unavailableOtaRollout=():OtaRolloutView=>({state:'unavailable',mode:null,published:false,selection:null});
