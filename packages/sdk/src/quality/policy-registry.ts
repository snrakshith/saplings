import type { ActorContext, Store } from '../types.js';
import { atomic, fail, integer, scope, text } from '../runtime/primitives.js';
export type GateKind='contract'|'security'|'isolation'|'performance'|'accessibility'|'localization'|'release';
export interface QualityGate {id:string;kind:GateKind;owner:string;severity:'blocker'|'warning';threshold:number;metric:string;direction:'min'|'max'}
export interface GateObservation {gateId:string;value:number;recordedAt:string;revision:number}
type StoredGate=QualityGate&{revision:number};
type StoredObservation=GateObservation&{id:string};
export class QualityPolicyRegistry {
  constructor(private readonly store:Store,private readonly authorize:(ctx:ActorContext,permission:string)=>Promise<void>){}
  async register(ctx:ActorContext,g:QualityGate,expectedRevision=0){
    scope(ctx);await this.authorize(ctx,'quality:write');text(g.id,'gate',200);text(g.owner,'owner',200);text(g.metric,'metric',200);integer(expectedRevision,'revision');
    if(!Number.isFinite(g.threshold)||!['min','max'].includes(g.direction)||!['blocker','warning'].includes(g.severity)||!['contract','security','isolation','performance','accessibility','localization','release'].includes(g.kind))return fail('Invalid gate');
    return atomic(this.store,ctx.tenantId,async tx=>{const old=await tx.get<StoredGate>(ctx.tenantId,'quality-gates',g.id);if((old?.revision??0)!==expectedRevision)return fail('Gate revision conflict','CONFLICT',409);const row={...g,revision:integer(expectedRevision+1,'revision',1)};await tx.put(ctx.tenantId,'quality-gates',row);return row;});
  }
  async record(ctx:ActorContext,o:GateObservation){
    scope(ctx);await this.authorize(ctx,'quality:observe');
    if(!Number.isFinite(o.value)||!Number.isFinite(Date.parse(o.recordedAt)))return fail('Invalid observation');
    return atomic(this.store,ctx.tenantId,async tx=>{const g=await tx.get<StoredGate>(ctx.tenantId,'quality-gates',text(o.gateId,'gate',200));if(!g||g.revision!==o.revision)return fail('Stale gate observation','CONFLICT',409);const old=await tx.get<StoredObservation>(ctx.tenantId,'quality-observations',g.id);if(old&&old.revision===o.revision&&Date.parse(old.recordedAt)>=Date.parse(o.recordedAt))return fail('Stale observation','CONFLICT',409);await tx.put(ctx.tenantId,'quality-observations',{...o,id:g.id});});
  }
  async evaluate(ctx:ActorContext,limit=100,after?:string){
    scope(ctx);await this.authorize(ctx,'quality:read');integer(limit,'limit',1,500);
    return atomic(this.store,ctx.tenantId,async tx=>{if(!tx.page)throw Error('Cursor pagination required');const batch=await tx.page<StoredGate>(ctx.tenantId,'quality-gates',limit,after);
      const items=await Promise.all(batch.items.map(async g=>{const o=await tx.get<StoredObservation>(ctx.tenantId,'quality-observations',g.id);const pass=o&&(g.direction==='min'?o.value>=g.threshold:o.value<=g.threshold);return {gateId:g.id,kind:g.kind,status:!o||o.revision!==g.revision?'unknown':pass?'pass':'fail',blocker:g.severity==='blocker',owner:g.owner};}));return {items,next:batch.next};
    });
  }
}
