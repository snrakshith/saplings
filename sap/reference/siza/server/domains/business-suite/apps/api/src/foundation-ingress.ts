import {Router} from 'express';
import {z} from 'zod';
import {createHmac,timingSafeEqual} from 'node:crypto';
import type {Pool} from 'pg';
const types={lms:['course.enrolled','course.published','learning.completed'],cms:['entry.published','entry.created','entry.updated','entry.unpublished','entry.archived'],forms:['form.published','response.submitted']} as const;
const event=z.object({id:z.string().uuid(),source:z.enum(['lms','cms','forms']),organizationId:z.string().uuid(),actorId:z.string().uuid(),resourceId:z.string().regex(/^(?:[a-f0-9]{24}|[a-f0-9-]{36})$/i),type:z.string(),version:z.literal(1)}).strict();
export function createEventIngress(pool:Pool){
 const router=Router();
 router.post('/',async(req,res)=>{
  const parsed=event.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'invalid_event'});
  const e=parsed.data;
  if(!(types[e.source] as readonly string[]).includes(e.type))return res.status(400).json({error:'invalid_event_type'});
  const key=process.env['SIZA_EVENT_KEY_'+(e.source==='forms'?'FORMA':e.source.toUpperCase())];
  const sig=req.get('x-siza-event-signature')??'';
  const expected=key&&key.length>=32?createHmac('sha256',key).update(JSON.stringify(e)).digest('hex'):'';
  if(!expected||!/^[a-f0-9]{64}$/.test(sig)||!timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(expected,'hex')))return res.status(401).json({error:'invalid_signature'});
  try{
   const result=await pool.query("INSERT INTO siza_outbox(id,organization_id,actor_id,resource,resource_id,event_type,version) SELECT $1,$2,$3,$4,$5,$6,1 WHERE EXISTS(SELECT 1 FROM users WHERE id=$3 AND organization_id=$2) ON CONFLICT(id) DO NOTHING",[e.id,e.organizationId,e.actorId,e.source,e.resourceId,e.type]);
   if(!result.rowCount){
    const {rows}=await pool.query('SELECT 1 FROM siza_outbox WHERE id=$1 AND organization_id=$2 AND actor_id=$3 AND resource=$4 AND resource_id=$5 AND event_type=$6',[e.id,e.organizationId,e.actorId,e.source,e.resourceId,e.type]);
    if(!rows.length)return res.status(409).json({error:'event_identity_conflict'});
   }
   res.status(202).json({accepted:true});
  }catch{return res.status(503).json({error:'event_ingress_unavailable'});}
 });
 return router;
}
