import {Router} from 'express';
import {z} from 'zod';
import type {Pool} from 'pg';
import {registry,domainFor,type Actor} from './foundation-policy.js';
const known=new Set([...Object.keys(registry).map(r=>domainFor(r)!), 'lms','cms','forms','presales','hrms-private','crm-all','presales-all','support-all','support-portal','export']);
const grants=z.record(z.string(),z.enum(['read','write'])).refine(g=>Object.keys(g).length<=known.size&&Object.keys(g).every(k=>known.has(k)));
const input=z.object({userId:z.string().uuid(),email:z.string().email().max(254),role:z.enum(['editor','viewer']),grants}).strict();
export function createMembershipRouter(pool:Pool){
 const router=Router();
 router.use((_req,res,next)=>{if((res.locals.actor as Actor).role!=='admin'){res.status(403).json({error:'forbidden'});return;}next();});
 router.get('/',async(_req,res)=>{
  const actor=res.locals.actor as Actor;
  try{const {rows}=await pool.query('SELECT id,email,role,disabled FROM users WHERE organization_id=$1 ORDER BY id LIMIT 100',[actor.org]);res.json(rows);}catch{res.status(503).json({error:'members_unavailable'});}
 });
 router.put('/:id',async(req,res)=>{
  const actor=res.locals.actor as Actor;
  const parsed=input.safeParse({...req.body,userId:req.params.id});
  if(!parsed.success||parsed.data.userId===actor.sub)return res.status(400).json({error:'invalid_member'});
  const {userId,email,role,grants}=parsed.data;
  const client=await pool.connect().catch(()=>undefined);
  if(!client)return res.status(503).json({error:'members_unavailable'});
  try{
   await client.query('BEGIN');
   // Cannot reassign another tenant or demote existing administrators.
   const result=await client.query("INSERT INTO users(id,organization_id,email,role,disabled) VALUES($1,$2,$3,$4,false) ON CONFLICT(id) DO UPDATE SET email=EXCLUDED.email,role=EXCLUDED.role,disabled=false WHERE users.organization_id=EXCLUDED.organization_id AND users.role<>'admin' RETURNING id",[userId,actor.org,email,role]);
   if(!result.rowCount){await client.query('ROLLBACK');return res.status(409).json({error:'membership_conflict'});}
   await client.query('DELETE FROM siza_domain_grants WHERE organization_id=$1 AND user_id=$2',[actor.org,userId]);
   for(const [domain,access] of Object.entries(grants))await client.query('INSERT INTO siza_domain_grants(organization_id,user_id,domain,access) VALUES($1,$2,$3,$4)',[actor.org,userId,domain,access]);
   await client.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'membership.upsert','members',$3)",[actor.org,actor.sub,userId]);
   await client.query('COMMIT');res.json({id:userId,role,grants});
  }catch{await client.query('ROLLBACK');res.status(503).json({error:'members_unavailable'});}finally{client.release();}
 });
 router.delete('/:id',async(req,res)=>{
  const actor=res.locals.actor as Actor,id=z.string().uuid().safeParse(req.params.id);
  if(!id.success||id.data===actor.sub)return res.status(400).json({error:'invalid_member'});
  const client=await pool.connect().catch(()=>undefined);
  if(!client)return res.status(503).json({error:'members_unavailable'});
  try{await client.query('BEGIN');const result=await client.query("UPDATE users SET disabled=true WHERE id=$1 AND organization_id=$2 AND role<>'admin' RETURNING id",[id.data,actor.org]);if(!result.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'not_found'});}await client.query('DELETE FROM siza_domain_grants WHERE organization_id=$1 AND user_id=$2',[actor.org,id.data]);await client.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'membership.disable','members',$3)",[actor.org,actor.sub,id.data]);await client.query('COMMIT');res.status(204).end();}
  catch{await client.query('ROLLBACK');res.status(503).json({error:'members_unavailable'});}finally{client.release();}
 });
 return router;
}
