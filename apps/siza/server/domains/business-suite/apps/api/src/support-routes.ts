import {Router} from 'express';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {supportDeadline} from '@saplings/sdk/support';
import {reportingWindow} from '@saplings/sdk/reporting';
import {can,type Actor} from './foundation-policy.js';
import {mayTransition,customerMessage,portalTicket} from './support-rules.mjs';
const uuid=z.string().uuid(),priority=z.enum(['low','normal','high','urgent']);
const intake=z.object({requestId:uuid,subject:z.string().trim().min(1).max(256),body:z.string().trim().min(1).max(12000),priority:priority.default('normal'),customerId:uuid.optional(),queueId:uuid.optional()}).strict();
const ticketPage=z.object({q:z.string().max(120).default(''),status:z.enum(['open','pending','resolved','closed']).optional(),priority:priority.optional(),limit:z.coerce.number().int().min(1).max(100).default(100),offset:z.coerce.number().int().min(0).max(10000).default(0)}).strict();
const message=z.object({body:z.string().trim().min(1).max(12000),internal:z.boolean().default(false)}).strict();
const scope=(actor:Actor,action:'read'|'write')=>can(actor,'support-all',action)||actor.role==='admin';
const err=(status:number,message:string)=>Object.assign(Error(message),{status});
async function transaction<T>(pool:Pool,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');const v=await fn(c);await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function audit(c:PoolClient,a:Actor,id:string,action:string){
 await c.query('INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,action,'tickets',id]);
 await c.query('INSERT INTO siza_outbox(organization_id,actor_id,resource,resource_id,event_type) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,'tickets',id,'support.'+action]);
}
async function linkedCustomer(c:Pool|PoolClient,a:Actor){const {rows}=await c.query('SELECT customer_id FROM siza_support_customer_links WHERE organization_id=$1 AND user_id=$2',[a.org,a.sub]);return rows[0]?.customer_id as string|undefined;}
async function ticket(c:Pool|PoolClient,a:Actor,id:string,action:'read'|'write',portal=false,lock=false){
 const customer=portal?await linkedCustomer(c,a):null;if(portal&&!customer)throw err(403,'customer_link_required');
 const {rows}=await c.query('SELECT t.* FROM tickets t WHERE t.organization_id=$1 AND t.id=$2 AND ('+(portal?'t.customer_id=$3':'($3::boolean OR t.record_owner_id=$4 OR EXISTS(SELECT 1 FROM siza_support_queue_members m WHERE m.organization_id=t.organization_id AND m.queue_id=t.queue_id AND m.user_id=$4))')+')'+(lock?' FOR UPDATE OF t':''),portal?[a.org,id,customer]:[a.org,id,scope(a,action),a.sub]);
 if(!rows.length)throw err(404,'ticket_not_found');return rows[0];
}
async function queueAllowed(c:PoolClient,a:Actor,id:string){const {rows}=await c.query('SELECT q.id FROM siza_support_queues q WHERE q.organization_id=$1 AND q.id=$2 AND ($3::boolean OR EXISTS(SELECT 1 FROM siza_support_queue_members m WHERE m.organization_id=q.organization_id AND m.queue_id=q.id AND m.user_id=$4))',[a.org,id,scope(a,'write'),a.sub]);if(!rows.length)throw err(403,'queue_denied');}
async function deadlines(c:PoolClient,a:Actor,p:string,now:number){
 const {rows}=await c.query('SELECT response_hours,resolution_hours FROM sla_policies WHERE organization_id=$1 AND priority=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[a.org,p]);
 const hours=(v:unknown,fallback:number)=>{const n=Number(v);return Number.isSafeInteger(n)&&n>0&&n<=720?n:fallback;};
 return [new Date(supportDeadline(now,hours(rows[0]?.response_hours,24)*3600000,now).dueAt),new Date(supportDeadline(now,hours(rows[0]?.resolution_hours,72)*3600000,now).dueAt)];
}
export function createSupportRouter(pool:Pool){
 const router=Router();
 const wrap=(action:'read'|'write',fn:(req:any,res:any,a:Actor)=>Promise<unknown>,portal=false)=>async(req:any,res:any)=>{
  const a=res.locals.actor as Actor;
  if(!a||!can(a,portal?'support-portal':'support',action))return res.status(403).json({error:'forbidden'});
  try{await fn(req,res,a);}catch(e){const v=e as {status?:number;message?:string};res.status(e instanceof z.ZodError?400:v.status??500).json({error:e instanceof z.ZodError?'invalid_request':v.status?v.message:'support_unavailable'});}
 };
 async function create(req:any,res:any,a:Actor,portal:boolean){
  const input=intake.parse(req.body);
  const row=await transaction(pool,async c=>{
   const customer=portal?await linkedCustomer(c,a):input.customerId;if(portal&&(!customer||input.customerId||input.queueId))throw err(403,'customer_link_required');
   if(customer&&!(await c.query('SELECT 1 FROM customers WHERE organization_id=$1 AND id=$2',[a.org,customer])).rowCount)throw err(400,'invalid_customer');
   if(input.queueId)await queueAllowed(c,a,input.queueId);
   const [responseDue,resolutionDue]=await deadlines(c,a,input.priority,Date.now());
   const {rows}=await c.query("INSERT INTO tickets(organization_id,record_owner_id,customer_id,subject,priority,status,queue_id,intake_key,response_due_at,resolution_due_at) VALUES($1,$2,$3,$4,$5,'open',$6,$7,$8,$9) ON CONFLICT(organization_id,intake_key) DO NOTHING RETURNING *",[a.org,a.sub,customer??null,input.subject,input.priority,input.queueId??null,input.requestId,responseDue,resolutionDue]);
   if(!rows.length){const existing=await c.query('SELECT id FROM tickets WHERE organization_id=$1 AND intake_key=$2 AND record_owner_id=$3',[a.org,input.requestId,a.sub]);if(!existing.rows.length)throw err(409,'intake_conflict');return ticket(c,a,existing.rows[0].id,'read',portal);}
   await c.query('INSERT INTO siza_support_messages(organization_id,ticket_id,author_id,body,internal) VALUES($1,$2,$3,$4,false)',[a.org,rows[0].id,a.sub,input.body]);
   await audit(c,a,rows[0].id,'created');return rows[0];
  });
  res.status(201).json(portal?portalTicket(row):row);
 }
 router.get('/tickets',wrap('read',async(req,res,a)=>{
  const q=ticketPage.parse(req.query);const {rows}=await pool.query("SELECT t.* FROM tickets t WHERE t.organization_id=$1 AND ($2::boolean OR t.record_owner_id=$3 OR EXISTS(SELECT 1 FROM siza_support_queue_members m WHERE m.organization_id=t.organization_id AND m.queue_id=t.queue_id AND m.user_id=$3)) AND coalesce(t.subject,'') ILIKE $4 AND ($5::text IS NULL OR t.status=$5) AND ($6::text IS NULL OR t.priority=$6) ORDER BY t.updated_at DESC,t.id DESC LIMIT $7 OFFSET $8",[a.org,scope(a,'read'),a.sub,'%'+q.q+'%',q.status??null,q.priority??null,q.limit,q.offset]);res.json(rows);
 }));
 router.post('/tickets',wrap('write',(req,res,a)=>create(req,res,a,false)));
 router.get('/portal/tickets',wrap('read',async(req,res,a)=>{const customer=await linkedCustomer(pool,a);if(!customer)throw err(403,'customer_link_required');const q=ticketPage.parse(req.query);const {rows}=await pool.query("SELECT * FROM tickets WHERE organization_id=$1 AND customer_id=$2 AND coalesce(subject,'') ILIKE $3 AND ($4::text IS NULL OR status=$4) AND ($5::text IS NULL OR priority=$5) ORDER BY updated_at DESC,id DESC LIMIT $6 OFFSET $7",[a.org,customer,'%'+q.q+'%',q.status??null,q.priority??null,q.limit,q.offset]);res.json(rows.map(portalTicket));},true));
 router.post('/portal/tickets',wrap('write',(req,res,a)=>create(req,res,a,true),true));
 for(const portal of [false,true]){
  const prefix=portal?'/portal/tickets':'/tickets';
  router.get(prefix+'/:id',wrap('read',async(req,res,a)=>{const t=await ticket(pool,a,uuid.parse(req.params.id),'read',portal);const {rows}=await pool.query('SELECT * FROM siza_support_messages WHERE organization_id=$1 AND ticket_id=$2 AND ($3::boolean OR internal=false) ORDER BY created_at,id LIMIT 500',[a.org,t.id,!portal]);res.json({ticket:portal?portalTicket(t):t,messages:portal?rows.map(customerMessage):rows});},portal));
  router.post(prefix+'/:id/messages',wrap('write',async(req,res,a)=>{const input=message.parse(req.body);if(portal&&input.internal)throw err(403,'internal_note_denied');const row=await transaction(pool,async c=>{const t=await ticket(c,a,uuid.parse(req.params.id),'write',portal,true);if(t.status==='closed')throw err(409,'ticket_closed');const {rows}=await c.query('INSERT INTO siza_support_messages(organization_id,ticket_id,author_id,body,internal) VALUES($1,$2,$3,$4,$5) RETURNING *',[a.org,t.id,a.sub,input.body,input.internal]);await c.query('UPDATE tickets SET updated_at=now(),first_response_at=CASE WHEN $3::boolean THEN coalesce(first_response_at,now()) ELSE first_response_at END WHERE organization_id=$1 AND id=$2',[a.org,t.id,!portal&&!input.internal]);await audit(c,a,t.id,input.internal?'note_added':'reply_added');return rows[0];});res.status(201).json(portal?customerMessage(row):row);},portal));
 }
 router.patch('/tickets/:id/status',wrap('write',async(req,res,a)=>{const {status}=z.object({status:z.enum(['open','pending','resolved','closed'])}).strict().parse(req.body);const row=await transaction(pool,async c=>{const t=await ticket(c,a,uuid.parse(req.params.id),'write',false,true);if(t.status===status)return t;if(!mayTransition(t.status,status))throw err(409,'invalid_transition');const {rows}=await c.query("UPDATE tickets SET status=$3,resolved_at=CASE WHEN $3='resolved' THEN now() WHEN $3='open' THEN NULL ELSE resolved_at END,updated_at=now() WHERE organization_id=$1 AND id=$2 RETURNING *",[a.org,t.id,status]);await audit(c,a,t.id,'status_'+status);return rows[0];});res.json(row);}));
 router.get('/queues',wrap('read',async(_req,res,a)=>{const {rows}=await pool.query('SELECT q.* FROM siza_support_queues q WHERE q.organization_id=$1 AND ($2::boolean OR EXISTS(SELECT 1 FROM siza_support_queue_members m WHERE m.organization_id=q.organization_id AND m.queue_id=q.id AND m.user_id=$3)) ORDER BY name LIMIT 100',[a.org,scope(a,'read'),a.sub]);res.json(rows);}));
 router.post('/queues',wrap('write',async(req,res,a)=>{if(a.role!=='admin')throw err(403,'admin_required');const {name}=z.object({name:z.string().trim().min(1).max(100)}).strict().parse(req.body);const {rows}=await pool.query('INSERT INTO siza_support_queues(organization_id,name) VALUES($1,$2) RETURNING *',[a.org,name]);res.status(201).json(rows[0]);}));
 router.put('/queues/:id/members/:user',wrap('write',async(req,res,a)=>{if(a.role!=='admin')throw err(403,'admin_required');const id=uuid.parse(req.params.id),user=uuid.parse(req.params.user);const q=await pool.query("INSERT INTO siza_support_queue_members(organization_id,queue_id,user_id) SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM siza_support_queues WHERE organization_id=$1 AND id=$2) AND EXISTS(SELECT 1 FROM users WHERE organization_id=$1 AND id=$3 AND NOT disabled) ON CONFLICT DO NOTHING",[a.org,id,user]);res.json({added:q.rowCount===1});}));
 router.patch('/tickets/:id/assignment',wrap('write',async(req,res,a)=>{if(a.role!=='admin'&&!scope(a,'write'))throw err(403,'assignment_denied');const input=z.object({queueId:uuid,ownerId:uuid}).strict().parse(req.body);const row=await transaction(pool,async c=>{const t=await ticket(c,a,uuid.parse(req.params.id),'write',false,true);await queueAllowed(c,a,input.queueId);if(!(await c.query('SELECT 1 FROM users u JOIN siza_support_queue_members m ON m.organization_id=u.organization_id AND m.user_id=u.id WHERE u.organization_id=$1 AND u.id=$2 AND m.queue_id=$3 AND NOT u.disabled',[a.org,input.ownerId,input.queueId])).rowCount)throw err(400,'invalid_owner');const {rows}=await c.query('UPDATE tickets SET queue_id=$3,record_owner_id=$4,updated_at=now() WHERE organization_id=$1 AND id=$2 RETURNING *',[a.org,t.id,input.queueId,input.ownerId]);await audit(c,a,t.id,'assigned');return rows[0];});res.json(row);}));
 router.put('/portal/links/:user',wrap('write',async(req,res,a)=>{if(a.role!=='admin')throw err(403,'admin_required');const user=uuid.parse(req.params.user),customer=uuid.parse(req.body.customerId);const result=await pool.query('INSERT INTO siza_support_customer_links(organization_id,user_id,customer_id) SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM users WHERE organization_id=$1 AND id=$2 AND NOT disabled) AND EXISTS(SELECT 1 FROM customers WHERE organization_id=$1 AND id=$3) ON CONFLICT(organization_id,user_id) DO UPDATE SET customer_id=EXCLUDED.customer_id',[a.org,user,customer]);if(!result.rowCount)throw err(400,'invalid_link');res.json({linked:true});}));
 router.post('/portal/tickets/:id/rating',wrap('write',async(req,res,a)=>{const input=z.object({score:z.number().int().min(1).max(5),comment:z.string().max(1000).optional()}).strict().parse(req.body);await transaction(pool,async c=>{const t=await ticket(c,a,uuid.parse(req.params.id),'write',true,true);if(!['resolved','closed'].includes(t.status))throw err(409,'not_resolved');await c.query('INSERT INTO siza_support_ratings(organization_id,ticket_id,customer_id,score,comment) VALUES($1,$2,$3,$4,$5) ON CONFLICT(organization_id,ticket_id,customer_id) DO UPDATE SET score=EXCLUDED.score,comment=EXCLUDED.comment',[a.org,t.id,t.customer_id,input.score,input.comment??null]);});res.json({saved:true});},true));
 router.delete('/queues/:id/members/:user',wrap('write',async(req,res,a)=>{
 if(a.role!=='admin')throw err(403,'admin_required');const id=uuid.parse(req.params.id),user=uuid.parse(req.params.user);
 await pool.query('DELETE FROM siza_support_queue_members WHERE organization_id=$1 AND queue_id=$2 AND user_id=$3',[a.org,id,user]);res.json({removed:true});
 }));
 router.get('/portal/knowledge',wrap('read',async(req,res,a)=>{
 if(!await linkedCustomer(pool,a))throw err(403,'customer_link_required');
 const q=z.string().max(120).parse(req.query.q??'');
 const {rows}=await pool.query("SELECT id,name,data->>'body' AS body FROM knowledge_articles WHERE organization_id=$1 AND status='published' AND (name ILIKE $2 OR data->>'body' ILIKE $2) ORDER BY updated_at DESC,id DESC LIMIT 50",[a.org,'%'+q+'%']);
 res.json(rows);
 },true));
 router.get('/report',wrap('read',async(req,res,a)=>{const end=Date.now(),w=reportingWindow(Number(req.query.start??end-30*86400000),Number(req.query.end??end));const {rows}=await pool.query("SELECT count(*)::int total,count(*) FILTER(WHERE status IN ('open','pending'))::int backlog,count(*) FILTER(WHERE first_response_at IS NULL AND response_due_at<=now())::int response_overdue,count(*) FILTER(WHERE resolved_at IS NULL AND resolution_due_at<=now() AND status NOT IN ('resolved','closed'))::int resolution_overdue,avg(extract(epoch FROM(first_response_at-created_at))) first_response_seconds,avg(extract(epoch FROM(resolved_at-created_at))) resolution_seconds,avg((SELECT avg(r.score) FROM siza_support_ratings r WHERE r.organization_id=t.organization_id AND r.ticket_id=t.id)) csat FROM tickets t WHERE organization_id=$1 AND created_at >= $2 AND created_at < $3 AND ($4::boolean OR record_owner_id=$5 OR EXISTS(SELECT 1 FROM siza_support_queue_members m WHERE m.organization_id=t.organization_id AND m.queue_id=t.queue_id AND m.user_id=$5))",[a.org,new Date(w.start),new Date(w.end),scope(a,'read'),a.sub]);res.json({...rows[0],start:w.start,end:w.end});}));
 return router;
}
