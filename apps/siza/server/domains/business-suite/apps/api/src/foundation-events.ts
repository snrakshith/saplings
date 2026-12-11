import type { Pool } from 'pg';
import { outbox, auditLogs } from './schema.js';
import type { Actor } from './foundation-policy.js';
export async function appendEvent(tx:any,actor:Actor,resource:string,resourceId:string,action:'create'|'update'){
  await tx.insert(auditLogs).values({organizationId:actor.org,actorId:actor.sub,action,resource,resourceId});
  await tx.insert(outbox).values({organizationId:actor.org,actorId:actor.sub,resource,resourceId,eventType:'business.'+action});
}
// One transactional local consumer. SKIP LOCKED permits concurrent workers;
// receipt, inbox projection and delivery acknowledgement commit together.
export async function processOne(pool:Pool):Promise<boolean>{
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const {rows}=await client.query('SELECT * FROM siza_outbox WHERE delivered_at IS NULL AND dead_at IS NULL AND available_at<=now() ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED');
    if(!rows.length){await client.query('COMMIT');return false;}
    const e=rows[0];
    await client.query('SAVEPOINT deliver');
    try {
      const receipt=await client.query("INSERT INTO siza_event_receipts(event_id,consumer,organization_id) VALUES($1,'workspace-inbox',$2) ON CONFLICT DO NOTHING RETURNING event_id",[e.id,e.organization_id]);
      if(receipt.rowCount)await client.query('INSERT INTO siza_workspace_notifications(event_id,organization_id,recipient_id,resource,resource_id,event_type) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_id) DO NOTHING',[e.id,e.organization_id,e.actor_id,e.resource,e.resource_id,e.event_type]);
      await client.query('UPDATE siza_outbox SET delivered_at=now() WHERE id=$1',[e.id]);
    }catch{
      await client.query('ROLLBACK TO SAVEPOINT deliver');
      await client.query("UPDATE siza_outbox SET attempts=attempts+1,available_at=now()+make_interval(secs=>LEAST(300,CAST(power(2,LEAST(attempts,8)) AS integer))),dead_at=CASE WHEN attempts+1>=8 THEN now() ELSE NULL END WHERE id=$1",[e.id]);
    }
    await client.query('COMMIT');return true;
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
export function startOutbox(pool:Pool){
  let running=false;
  const timer=setInterval(async()=>{
    if(running)return;
    running=true;
    try{for(let i=0;i<25&&await processOne(pool);i++){/* bounded drain */}}
    catch{console.error('Siza outbox worker unavailable');}
    finally{running=false;}
  },1000);
  timer.unref();
  return ()=>clearInterval(timer);
}

export async function replayDeadEvent(pool:Pool,actor:Actor,eventId:string){
  if(actor.role!=='admin')return false;
  const {rowCount}=await pool.query('UPDATE siza_outbox SET attempts=0,available_at=now(),dead_at=NULL WHERE id=$1 AND organization_id=$2 AND dead_at IS NOT NULL AND delivered_at IS NULL',[eventId,actor.org]);
  return rowCount===1;
}
