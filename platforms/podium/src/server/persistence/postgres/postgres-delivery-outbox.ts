import {randomUUID} from 'node:crypto';
import type {RuntimeScope} from '../../../shared/runtime-operations.js';
import {decodeDeliveryEvent,type DeliveryOutbox} from '../../delivery/outbox.js';
import {pgTransaction,type PgPool} from './postgres-repository.js';
const where='project_id=$1 AND tenant_id=$2 AND environment=$3',clock='floor(extract(epoch FROM clock_timestamp())*1000)::bigint';
const keys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment];
export class PostgresDeliveryOutbox implements DeliveryOutbox{
 constructor(private readonly pool:PgPool){}
 async claim(scope:RuntimeScope){
  return pgTransaction(this.pool,async c=>{
   await c.query("UPDATE console_pg_delivery_outbox SET state='dead',lease_token=NULL,lease_until=NULL WHERE "+where+" AND state='running' AND lease_until<="+clock+" AND attempts>=5",keys(scope));
   const row=(await c.query("SELECT * FROM console_pg_delivery_outbox WHERE "+where+" AND attempts<5 AND ((state='pending' AND available_at<="+clock+") OR (state='running' AND lease_until<="+clock+")) ORDER BY at,event_key LIMIT 1 FOR UPDATE SKIP LOCKED",keys(scope))).rows[0];
   if(!row)return null;
   const token=randomUUID();
   await c.query("UPDATE console_pg_delivery_outbox SET state='running',attempts=attempts+1,lease_token=$5,lease_until="+clock+"+60000 WHERE "+where+" AND event_key=$4",[...keys(scope),row.event_key,token]);
   return {event:decodeDeliveryEvent(row),token};
  });
 }
 async settle(scope:RuntimeScope,key:string,token:string,success:boolean){
  return (await this.pool.query("UPDATE console_pg_delivery_outbox SET state=CASE WHEN $6::boolean THEN 'delivered' WHEN attempts>=5 THEN 'dead' ELSE 'pending' END,available_at="+clock+"+attempts*10000,lease_token=NULL,lease_until=NULL WHERE "+where+" AND event_key=$4 AND state='running' AND lease_token=$5 AND lease_until>"+clock,[...keys(scope),key,token,success])).rowCount===1;
 }
}
