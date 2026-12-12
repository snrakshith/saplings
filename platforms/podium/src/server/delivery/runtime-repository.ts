import type {RuntimeScope,RuntimeDomain,RuntimeOperation,RuntimeStatus,DeliveryDashboard,RuntimeInventoryQuery,RuntimeInventoryPage,MobileProjectProfile} from '../../shared/runtime-operations.js';
import type {AltairServiceProfile} from '@saplings/types/delivery';
type Maybe<T>=T|Promise<T>;
/** Common control-plane contract. No caller may silently fall back to another database. */
export interface RuntimeRepository {
 get(scope:RuntimeScope,domain:RuntimeDomain,id:string):Maybe<RuntimeOperation>;
 list(scope:RuntimeScope,domain:RuntimeDomain):Maybe<RuntimeOperation[]>;
 page?(scope:RuntimeScope,domain:RuntimeDomain,query:RuntimeInventoryQuery):Maybe<RuntimeInventoryPage>;
 summary(scope:RuntimeScope,domain:RuntimeDomain):Maybe<Record<RuntimeStatus,number>>;
 dashboard?(scope:RuntimeScope,domain:RuntimeDomain):Maybe<DeliveryDashboard>;
 altairServices?(scope:RuntimeScope):Maybe<AltairServiceProfile[]>;
 createAltairService?(scope:RuntimeScope,actor:string,raw:unknown):Maybe<AltairServiceProfile>;
 mobileProfiles?(scope:RuntimeScope):Maybe<MobileProjectProfile[]>;
 createMobileProfile?(scope:RuntimeScope,actor:string,raw:unknown):Maybe<MobileProjectProfile>;
 history(scope:RuntimeScope,domain:RuntimeDomain,id:string):Maybe<Record<string,unknown>[]>;
 request(scope:RuntimeScope,domain:RuntimeDomain,actor:string,idem:unknown,raw:unknown):Maybe<RuntimeOperation>;
 transition(scope:RuntimeScope,domain:RuntimeDomain,id:string,expected:unknown,actor:string,action:'approve'|'cancel'):Maybe<RuntimeOperation>;
 claim(scope:RuntimeScope,domain:RuntimeDomain,worker:string):Maybe<{operation:RuntimeOperation;token:string}|null>;
 heartbeat(scope:RuntimeScope,domain:RuntimeDomain,id:string,token:string):Maybe<boolean>;
 reconcile(scope:RuntimeScope,domain:RuntimeDomain,id:string,expected:number,actor:string,status:'succeeded'|'failed'):Maybe<RuntimeOperation>;
 settle(scope:RuntimeScope,domain:RuntimeDomain,id:string,token:string,worker:string,status:'succeeded'|'failed'|'unknown'):Maybe<RuntimeOperation>;
}
