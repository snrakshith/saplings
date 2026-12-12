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
 const teamInput=z.object({name:z.string().trim().min(1).max(100),grants}).strict();
 router.get('/teams',async(_req,res)=>{const a=res.locals.actor as Actor;try{const {rows}=await pool.query("SELECT t.id,t.name,t.grants,coalesce((SELECT json_agg(m.user_id ORDER BY m.user_id) FROM siza_workspace_team_members m WHERE m.organization_id=t.organization_id AND m.team_id=t.id),'[]'::json) members FROM siza_workspace_teams t WHERE t.organization_id=$1 ORDER BY t.name,t.id LIMIT 100",[a.org]);res.set('Cache-Control','no-store').json(rows);}catch{res.status(503).json({error:'teams_unavailable'});}});
 router.post('/teams',async(req,res)=>{const a=res.locals.actor as Actor,p=teamInput.safeParse(req.body);if(!p.success)return res.status(400).json({error:'invalid_team'});const c=await pool.connect().catch(()=>undefined);if(!c)return res.status(503).json({error:'teams_unavailable'});try{await c.query('BEGIN');const {rows}=await c.query('INSERT INTO siza_workspace_teams(organization_id,name,grants) VALUES($1,$2,$3::jsonb) RETURNING id,name,grants',[a.org,p.data.name,JSON.stringify(p.data.grants)]);await c.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'team.create','teams',$3)",[a.org,a.sub,rows[0].id]);await c.query('COMMIT');res.status(201).json(rows[0]);}catch(e){await c.query('ROLLBACK');res.status((e as {code?:string}).code==='23505'?409:503).json({error:'team_create_failed'});}finally{c.release();}});
 for(const method of ['put','delete'] as const)router[method]('/teams/:team/members/:user',async(req,res)=>{
  const a=res.locals.actor as Actor,ids=z.object({team:z.string().uuid(),user:z.string().uuid()}).safeParse(req.params);if(!ids.success)return res.status(400).json({error:'invalid_member'});
  const c=await pool.connect().catch(()=>undefined);if(!c)return res.status(503).json({error:'teams_unavailable'});
  try{await c.query('BEGIN');const {team,user}=ids.data;const target=await c.query('SELECT id FROM siza_workspace_teams WHERE organization_id=$1 AND id=$2 FOR UPDATE',[a.org,team]);if(!target.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:'team_not_found'});}
   if(method==='put'){const member=await c.query("SELECT id FROM users WHERE organization_id=$1 AND id=$2 AND NOT disabled AND role<>'admin' FOR UPDATE",[a.org,user]);if(!member.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:'member_not_found'});}await c.query('INSERT INTO siza_workspace_team_members(organization_id,team_id,user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[a.org,team,user]);}
   else await c.query('DELETE FROM siza_workspace_team_members WHERE organization_id=$1 AND team_id=$2 AND user_id=$3',[a.org,team,user]);
   await c.query('INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,method==='put'?'team.member_add':'team.member_remove','teams',team]);await c.query('COMMIT');res.json({saved:true});
  }catch{await c.query('ROLLBACK');res.status(503).json({error:'teams_unavailable'});}finally{c.release();}
 });
 router.put('/teams/:team',async(req,res)=>{const a=res.locals.actor as Actor,id=z.string().uuid().safeParse(req.params.team),p=teamInput.safeParse(req.body);if(!id.success||!p.success)return res.status(400).json({error:'invalid_team'});const c=await pool.connect().catch(()=>undefined);if(!c)return res.status(503).json({error:'teams_unavailable'});try{await c.query('BEGIN');const {rows}=await c.query('UPDATE siza_workspace_teams SET name=$3,grants=$4::jsonb WHERE organization_id=$1 AND id=$2 RETURNING id,name,grants',[a.org,id.data,p.data.name,JSON.stringify(p.data.grants)]);if(!rows.length){await c.query('ROLLBACK');return res.status(404).json({error:'team_not_found'});}await c.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'team.update','teams',$3)",[a.org,a.sub,id.data]);await c.query('COMMIT');res.json(rows[0]);}catch(e){await c.query('ROLLBACK');res.status((e as {code?:string}).code==='23505'?409:503).json({error:'team_update_failed'});}finally{c.release();}});
 router.delete('/teams/:team',async(req,res)=>{const a=res.locals.actor as Actor,id=z.string().uuid().safeParse(req.params.team);if(!id.success)return res.status(400).json({error:'invalid_team'});const c=await pool.connect().catch(()=>undefined);if(!c)return res.status(503).json({error:'teams_unavailable'});try{await c.query('BEGIN');const result=await c.query('DELETE FROM siza_workspace_teams WHERE organization_id=$1 AND id=$2',[a.org,id.data]);if(!result.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:'team_not_found'});}await c.query('DELETE FROM siza_workspace_team_members WHERE organization_id=$1 AND team_id=$2',[a.org,id.data]);await c.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'team.delete','teams',$3)",[a.org,a.sub,id.data]);await c.query('COMMIT');res.status(204).end();}catch{await c.query('ROLLBACK');res.status(503).json({error:'teams_unavailable'});}finally{c.release();}});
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
  try{await client.query('BEGIN');const result=await client.query("UPDATE users SET disabled=true WHERE id=$1 AND organization_id=$2 AND role<>'admin' RETURNING id",[id.data,actor.org]);if(!result.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'not_found'});}await client.query('DELETE FROM siza_domain_grants WHERE organization_id=$1 AND user_id=$2',[actor.org,id.data]);await client.query('DELETE FROM siza_workspace_team_members WHERE organization_id=$1 AND user_id=$2',[actor.org,id.data]);await client.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,'membership.disable','members',$3)",[actor.org,actor.sub,id.data]);await client.query('COMMIT');res.status(204).end();}
  catch{await client.query('ROLLBACK');res.status(503).json({error:'members_unavailable'});}finally{client.release();}
 });
 return router;
}
