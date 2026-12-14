import type {PoolClient} from 'pg';
import type {Store} from '@saplings/types/core';
import {sendInAppNotification} from '@saplings/sdk/notifications';
type Envelope={id:string;organization_id:string;actor_id:string;resource:string;resource_id:string;event_type:string};
// Narrow Store adapter: the SDK canonical writer shares the outbox transaction.
// It cannot access other tenants, other collections or arbitrary recipients.
export async function projectNotification(client:PoolClient,event:Envelope){
 const tenant=event.organization_id;
 const check=(tenantId:string,collection:string)=>{if(tenantId!==tenant||!['tenant-profile','inapp-notifications'].includes(collection))throw Error('notification scope denied');};
 const store:Store={
  async transaction(tenantId,work){check(tenantId,'inapp-notifications');return work(store);},
  async get<T>(tenantId:string,collection:string,id:string):Promise<T|undefined>{
   check(tenantId,collection);
   if(collection==='tenant-profile'){
    if(id!=='profile')return undefined;
    const result=await client.query('SELECT id FROM organizations WHERE id=$1',[tenant]);
    return {status:result.rowCount===1?'active':'inactive'} as T;
   }
   const {rows}=await client.query('SELECT sdk_id AS id,recipient_id AS "to",body,(read_at IS NOT NULL) AS read FROM siza_workspace_notifications WHERE organization_id=$1 AND sdk_id=$2',[tenant,id]);
   return rows[0] as T|undefined;
  },
  async put<T extends {id:string}>(tenantId:string,collection:string,record:T){
   check(tenantId,collection);
   if(collection!=='inapp-notifications')throw Error('notification collection denied');
   const value=record as T&{to?:string;body?:string};
   if(value.to!==event.actor_id||typeof value.body!=='string')throw Error('notification recipient denied');
   await client.query('INSERT INTO siza_workspace_notifications(event_id,sdk_id,body,organization_id,recipient_id,resource,resource_id,event_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(event_id) DO NOTHING',[event.id,value.id,value.body,tenant,event.actor_id,event.resource,event.resource_id,event.event_type]);
  },
  async list(){throw Error('notification list not supported by writer');},
  async delete(){throw Error('notification delete not supported by writer');}
 };
 return sendInAppNotification(store,{tenantId:tenant,actorId:event.actor_id},{to:event.actor_id,body:event.resource+' '+event.event_type,eventKey:event.id});
}
