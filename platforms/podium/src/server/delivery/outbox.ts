import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
export type DeliveryEvent={key:string;kind:'website'|'runtime';resourceId:string;status:string;revision:number;at:number};
type Claim={event:DeliveryEvent;token:string};
type Maybe<T>=T|Promise<T>;
export interface DeliveryOutbox {
 claim(scope:RuntimeScope):Maybe<Claim|null>;
 settle(scope:RuntimeScope,key:string,token:string,success:boolean):Maybe<boolean>;
}
export const deliveryOutboxSchema=`
CREATE TABLE IF NOT EXISTS podium_delivery_outbox (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 event_key TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('website','runtime')),resource_id TEXT NOT NULL,status TEXT NOT NULL,revision INTEGER NOT NULL,at INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','delivered','dead')),attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 available_at INTEGER NOT NULL DEFAULT 0,lease_token TEXT,lease_until INTEGER,
 PRIMARY KEY(project_id,tenant_id,environment,event_key),FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS podium_delivery_outbox_queue ON podium_delivery_outbox(project_id,tenant_id,environment,state,available_at,at,event_key);
`;
const where='project_id=? AND tenant_id=? AND environment=?';
const keys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
export function decodeDeliveryEvent(row:Record<string,unknown>):DeliveryEvent {
 return {key:String(row.event_key),kind:row.kind as DeliveryEvent['kind'],resourceId:String(row.resource_id),status:String(row.status),revision:Number(row.revision),at:Number(row.at)};
}
/** Journal entries are produced by source-event triggers in the same transaction. No payloads or credentials. */
export class SqliteDeliveryOutbox implements DeliveryOutbox{
 constructor(private readonly db:DatabaseSync,private readonly now=Date.now){db.exec(deliveryOutboxSchema);}
 claim(scope:RuntimeScope):Claim|null{
  this.db.exec('BEGIN IMMEDIATE');
  try{
   const now=this.now();
   this.db.prepare("UPDATE podium_delivery_outbox SET state='dead',lease_token=NULL,lease_until=NULL WHERE "+where+" AND state='running' AND lease_until<=? AND attempts>=5").run(...keys(scope),now);
   const row=this.db.prepare("SELECT * FROM podium_delivery_outbox WHERE "+where+" AND attempts<5 AND ((state='pending' AND available_at<=?) OR (state='running' AND lease_until<=?)) ORDER BY at,event_key LIMIT 1").get(...keys(scope),now,now);
   if(!row){this.db.exec('COMMIT');return null;}
   const token=randomUUID();
   this.db.prepare("UPDATE podium_delivery_outbox SET state='running',attempts=attempts+1,lease_token=?,lease_until=? WHERE "+where+" AND event_key=?").run(token,now+60000,...keys(scope),String(row.event_key));
   this.db.exec('COMMIT');return {event:decodeDeliveryEvent(row),token};
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 settle(scope:RuntimeScope,key:string,token:string,success:boolean){
  const now=this.now();
  return this.db.prepare("UPDATE podium_delivery_outbox SET state=CASE WHEN ?=1 THEN 'delivered' WHEN attempts>=5 THEN 'dead' ELSE 'pending' END,available_at=?+attempts*10000,lease_token=NULL,lease_until=NULL WHERE "+where+" AND event_key=? AND state='running' AND lease_token=? AND lease_until>?").run(success?1:0,now,...keys(scope),key,token,now).changes===1;
 }
}
/** At-least-once: handlers must deduplicate by (scope,event.key), including after a process crash. */
export async function relayDeliveryEvent(outbox:DeliveryOutbox,scope:RuntimeScope,handler:(scope:RuntimeScope,event:DeliveryEvent,signal:AbortSignal)=>Promise<void>,stop:AbortSignal){
 if(stop.aborted)return false;
 const claimed=await outbox.claim(scope);if(!claimed)return false;
 const signal=AbortSignal.any([stop,AbortSignal.timeout(30000)]);
 let success=false;
 try{if(!signal.aborted){await handler(scope,claimed.event,signal);success=!signal.aborted;}}catch{/* bounded retry; never persist provider error text */}
 return outbox.settle(scope,claimed.event.key,claimed.token,success);
}
