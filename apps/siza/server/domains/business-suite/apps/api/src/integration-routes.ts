import {Router} from 'express';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import {can,type Actor} from './foundation-policy.js';
import {supportDeadline} from '@saplings/sdk/support';
const uuid=z.string().uuid(),oid=z.string().regex(/^[a-f0-9]{24}$/i),question=z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const fail=(status:number,message:string)=>Object.assign(Error(message),{status});
const fingerprint=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
async function source(req:any,base:string,path:string,method='GET'){
 const headers:Record<string,string>={authorization:req.get('authorization')??''};
 if(method==='POST'&&base==='http://127.0.0.1:5103'){
  const response=await fetch(base+'/api/auth/csrf',{signal:AbortSignal.timeout(3000),redirect:'error'});
  if(!response.ok)throw fail(503,'csrf_unavailable');const {csrfToken}=await response.json();
  if(typeof csrfToken!=='string'||!/^[a-f0-9]{64}$/.test(csrfToken))throw fail(503,'csrf_unavailable');
  headers['X-CSRF-Token']=csrfToken;headers.cookie='lmsCsrfToken='+csrfToken;
 }
 const response=await fetch(base+path,{method,headers,signal:AbortSignal.timeout(5000),redirect:'error'});
 if(!response.ok)throw fail(response.status===404?404:response.status===409?409:503,'source_unavailable_or_denied');
 const v=await response.json();if(v.organizationId!==req.resActor.org)throw fail(403,'source_scope_mismatch');return v;
}
async function atomic<T>(pool:Pool,a:Actor,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[a.org]);const v=await fn(c);await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function audit(c:PoolClient,a:Actor,resource:string,id:string,action:string){
 await c.query('INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,action,resource,id]);
 await c.query('INSERT INTO siza_outbox(organization_id,actor_id,resource,resource_id,event_type) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,resource,id,action]);
}
async function once(c:PoolClient,a:Actor,kind:string,key:string,input:unknown,fn:()=>Promise<Record<string,unknown>>){
 const digest=fingerprint(input),old=(await c.query('SELECT fingerprint,result FROM siza_integration_receipts WHERE organization_id=$1 AND kind=$2 AND source_key=$3',[a.org,kind,key])).rows[0];
 if(old){if(old.fingerprint!==digest)throw fail(409,'source_already_processed_with_different_input');return {...old.result,replayed:true};}
 const result=await fn();await c.query('INSERT INTO siza_integration_receipts(organization_id,kind,source_key,fingerprint,result,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[a.org,kind,key,digest,JSON.stringify(result),a.sub]);return {...result,replayed:false};
}
export function createIntegrationRouter(pool:Pool){
 const router=Router();
 const wrap=(grants:string[],fn:(req:any,res:any,a:Actor)=>Promise<unknown>)=>async(req:any,res:any)=>{
 const a=res.locals.actor as Actor;if(!a||a.role!=='admin'||grants.some(g=>!can(a,g,'write')))return res.status(403).json({error:'integration_admin_scope_required'});
 req.resActor=a;res.set('Cache-Control','no-store');
 try{await fn(req,res,a);}catch(e){const v=e as {status?:number;message?:string;code?:string};res.status(e instanceof z.ZodError?400:v.code==='23505'?409:v.status??503).json({error:e instanceof z.ZodError?'invalid_input':v.code==='23505'?'conflict':v.status?v.message:'integration_unavailable'});}
 };
 router.post('/forms/lead',wrap(['forms','crm','ads'],async(req,res,a)=>{
 const input=z.object({responseId:oid,nameQuestion:question,campaignId:uuid,utmSource:z.string().trim().min(1).max(100)}).strict().parse(req.body);
 const v=await source(req,'http://127.0.0.1:5102','/api/responses/integration/'+input.responseId+'?'+new URLSearchParams({kind:'lead',nameQuestion:input.nameQuestion}));
 const data=z.object({id:oid,name:z.string().max(256),email:z.string().email(),consent:z.literal(true),version:z.number().int()}).parse(v);if(data.id!==input.responseId)throw fail(409,'source_mismatch');
 const result=await atomic(pool,a,c=>once(c,a,'form-lead',input.responseId,input,async()=>{
 const campaign=(await c.query('SELECT id FROM campaigns WHERE organization_id=$1 AND id=$2',[a.org,input.campaignId])).rows[0];if(!campaign)throw fail(404,'campaign_not_found');
 const contact=(await c.query('INSERT INTO contacts(organization_id,record_owner_id,name,email,source,metadata) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[a.org,a.sub,data.name,data.email,'form',JSON.stringify({data:{email:data.email,source:'form',consented:true},consentEvidence:{responseId:data.id,version:data.version}})])).rows[0];
 const lead=(await c.query("INSERT INTO leads(organization_id,record_owner_id,contact_id,source,status,score,metadata) VALUES($1,$2,$3,'form','new','0',$4) RETURNING id",[a.org,a.sub,contact.id,JSON.stringify({data:{contactId:contact.id,source:'form',score:0},attribution:{campaignId:input.campaignId,utmSource:input.utmSource,verification:'operator-supplied'}})])).rows[0];
 await c.query("INSERT INTO marketing_events(organization_id,contact_id,campaign_id,event_type,value) VALUES($1,$2,$3,'form_lead','1')",[a.org,contact.id,input.campaignId]);
 await audit(c,a,'leads',lead.id,'integration.form_lead');return {leadId:lead.id,contactId:contact.id};
 }));res.json(result);
 }));
 router.post('/crm/discovery',wrap(['crm','presales'],async(req,res,a)=>{
 const input=z.object({opportunityId:uuid,requirements:z.string().trim().min(1).max(12000),stakeholders:z.string().trim().min(1).max(12000),qualification:z.string().trim().min(1).max(12000)}).strict().parse(req.body);
 res.json(await atomic(pool,a,c=>once(c,a,'crm-discovery',input.opportunityId,input,async()=>{
 const op=(await c.query('SELECT id,name,stage,record_owner_id FROM opportunities WHERE organization_id=$1 AND id=$2 FOR UPDATE',[a.org,input.opportunityId])).rows[0];if(!op||!['discovery','proposal','negotiation'].includes(op.stage))throw fail(409,'qualified_opportunity_required');
 const row=(await c.query("INSERT INTO discovery_records(organization_id,record_owner_id,name,status,data) VALUES($1,$2,$3,'draft',$4) RETURNING id",[a.org,op.record_owner_id,op.name,JSON.stringify(input)])).rows[0];
 await audit(c,a,'discovery_records',row.id,'integration.discovery_created');return {discoveryId:row.id};
 })));
 }));
 router.post('/crm/customer',wrap(['crm','support'],async(req,res,a)=>{
 const input=z.object({opportunityId:uuid}).strict().parse(req.body);
 res.json(await atomic(pool,a,c=>once(c,a,'crm-customer',input.opportunityId,input,async()=>{
 const op=(await c.query("SELECT o.id,c.name,c.email,c.company FROM opportunities o JOIN leads l ON l.organization_id=o.organization_id AND l.id::text=o.lead_id JOIN contacts c ON c.organization_id=l.organization_id AND c.id::text=l.contact_id WHERE o.organization_id=$1 AND o.id=$2 AND o.stage='won'",[a.org,input.opportunityId])).rows[0];if(!op||!op.email)throw fail(409,'won_opportunity_with_contact_required');
 const existing=(await c.query('SELECT id FROM customers WHERE organization_id=$1 AND lower(email)=lower($2) LIMIT 2',[a.org,op.email])).rows;if(existing.length>1)throw fail(409,'ambiguous_customer');
 const customer=existing[0]??(await c.query("INSERT INTO customers(organization_id,name,email,company,status) VALUES($1,$2,$3,$4,'active') RETURNING id",[a.org,op.name,op.email,op.company])).rows[0];
 const onboarding=(await c.query("INSERT INTO onboardings(organization_id,record_owner_id,customer_id,status,owner_id) VALUES($1,$2,$3,'pending',$2) RETURNING id",[a.org,a.sub,customer.id])).rows[0];
 await audit(c,a,'onboardings',onboarding.id,'integration.customer_handoff');return {customerId:customer.id,onboardingId:onboarding.id};
 })));
 }));
 router.post('/hrms/member-link',wrap(['hrms','hrms-private','lms'],async(req,res,a)=>{
 const input=z.object({employeeId:uuid,userId:uuid}).strict().parse(req.body);
 res.json(await atomic(pool,a,async c=>{
 const found=(await c.query("SELECT e.id FROM employees e JOIN users u ON u.organization_id=e.organization_id AND lower(u.email)=lower(e.email) WHERE e.organization_id=$1 AND e.id=$2 AND u.id=$3 AND e.status='active' AND NOT u.disabled",[a.org,input.employeeId,input.userId])).rows[0];if(!found)throw fail(409,'active_employee_member_email_match_required');
 const old=(await c.query('SELECT user_id FROM siza_employee_members WHERE organization_id=$1 AND employee_id=$2',[a.org,input.employeeId])).rows[0];if(old&&old.user_id!==input.userId)throw fail(409,'existing_link_requires_review');
 if(old)return {linked:true,replayed:true};
 await c.query('INSERT INTO siza_employee_members(organization_id,employee_id,user_id) VALUES($1,$2,$3)',[a.org,input.employeeId,input.userId]);
 await audit(c,a,'employees',input.employeeId,'integration.member_linked');return {linked:true};
 }));
 }));
 router.post('/hrms/training',wrap(['hrms','hrms-private','lms'],async(req,res,a)=>{
 const input=z.object({employeeId:uuid,courseId:oid}).strict().parse(req.body);
 const link=(await pool.query("SELECT m.user_id FROM siza_employee_members m JOIN employees e ON e.organization_id=m.organization_id AND e.id=m.employee_id JOIN users u ON u.organization_id=m.organization_id AND u.id=m.user_id WHERE m.organization_id=$1 AND m.employee_id=$2 AND e.status='active' AND NOT u.disabled AND lower(e.email)=lower(u.email)",[a.org,input.employeeId])).rows[0];if(!link)throw fail(409,'employee_member_link_required');
 const v=await source(req,'http://127.0.0.1:5103','/api/courses/'+input.courseId+'/integration/assign/'+link.user_id,'POST');
 const data=z.object({courseId:oid,learnerId:uuid,revision:z.number().int().positive()}).parse(v);
 if(data.courseId!==input.courseId||data.learnerId!==link.user_id)throw fail(409,'source_mismatch');
 res.json(await atomic(pool,a,c=>once(c,a,'hrms-training',input.employeeId+':'+input.courseId+':'+data.revision,{...input,revision:data.revision},async()=>{
 const row=(await c.query("INSERT INTO siza_learning_assignments(organization_id,employee_id,learner_id,course_id,revision) VALUES($1,$2,$3,$4,$5) RETURNING id",[a.org,input.employeeId,link.user_id,input.courseId,data.revision])).rows[0];await audit(c,a,'employees',input.employeeId,'integration.training_requested');return {assignmentId:row.id,revision:data.revision,status:'requested'};
 })));
 }));
 router.post('/hrms/training/:id/sync',wrap(['hrms','hrms-private','lms'],async(req,res,a)=>{
 const id=uuid.parse(req.params.id),row=(await pool.query('SELECT * FROM siza_learning_assignments WHERE organization_id=$1 AND id=$2',[a.org,id])).rows[0];if(!row)throw fail(404,'assignment_not_found');
 const v=await source(req,'http://127.0.0.1:5103','/api/courses/'+row.course_id+'/integration/completion/'+row.learner_id+'?revision='+row.revision);
 const data=z.object({courseId:oid,learnerId:uuid,revision:z.number().int(),certificateId:uuid,completedAt:z.string().datetime({offset:true})}).parse(v);
 if(data.courseId!==row.course_id||data.learnerId!==row.learner_id||data.revision!==row.revision)throw fail(409,'source_mismatch');
 res.json(await atomic(pool,a,c=>once(c,a,'training-completion',id,data,async()=>{await c.query("UPDATE siza_learning_assignments SET status='completed',certificate_id=$3,completed_at=$4 WHERE organization_id=$1 AND id=$2",[a.org,id,data.certificateId,data.completedAt]);await audit(c,a,'employees',row.employee_id,'integration.training_completed');return {assignmentId:id,status:'completed'};})));
 }));
 router.post('/forms/ticket',wrap(['forms','support'],async(req,res,a)=>{
 const input=z.object({responseId:oid,nameQuestion:question,bodyQuestion:question}).strict().parse(req.body);
 const v=await source(req,'http://127.0.0.1:5102','/api/responses/integration/'+input.responseId+'?'+new URLSearchParams({kind:'ticket',nameQuestion:input.nameQuestion,bodyQuestion:input.bodyQuestion}));
 const data=z.object({id:oid,name:z.string().max(256),body:z.string().max(12000)}).parse(v);if(data.id!==input.responseId)throw fail(409,'source_mismatch');
 res.json(await atomic(pool,a,c=>once(c,a,'form-ticket',input.responseId,input,async()=>{
 const now=Date.now(),row=(await c.query("INSERT INTO tickets(organization_id,record_owner_id,subject,priority,status,response_due_at,resolution_due_at) VALUES($1,$2,$3,'normal','open',$4,$5) RETURNING id",[a.org,a.sub,data.name,new Date(supportDeadline(now,86400000,now).dueAt),new Date(supportDeadline(now,259200000,now).dueAt)])).rows[0];
 await c.query('INSERT INTO siza_support_messages(organization_id,ticket_id,author_id,body,internal) VALUES($1,$2,$3,$4,false)',[a.org,row.id,a.sub,data.body]);await audit(c,a,'tickets',row.id,'integration.form_ticket');return {ticketId:row.id};
 })));
 }));
 router.post('/cms/knowledge',wrap(['cms','support'],async(req,res,a)=>{
 const input=z.object({contentId:uuid}).strict().parse(req.body),v=await source(req,'http://127.0.0.1:5106','/api/workspace/knowledge/'+input.contentId);
 const data=z.object({id:uuid,version:z.number().int().positive(),title:z.string().max(256),body:z.string().max(50000)}).parse(v);if(data.id!==input.contentId)throw fail(409,'source_mismatch');
 res.json(await atomic(pool,a,c=>once(c,a,'cms-knowledge',input.contentId+':'+data.version,input,async()=>{
 const row=(await c.query("INSERT INTO knowledge_articles(organization_id,name,status,data) VALUES($1,$2,'draft',$3) RETURNING id",[a.org,data.title,JSON.stringify({body:data.body,contentId:data.id,version:data.version})])).rows[0];
 await audit(c,a,'knowledge_articles',row.id,'integration.knowledge_draft');return {articleId:row.id,status:'draft'};
 })));
 }));
 router.get('/hrms/payroll-preview',wrap(['hrms','hrms-private','wfm','export'],async(req,res,a)=>{
 const start=z.string().datetime({offset:true}).parse(req.query.start),end=z.string().datetime({offset:true}).parse(req.query.end);
 if(Date.parse(end)<=Date.parse(start)||Date.parse(end)-Date.parse(start)>32*86400000)throw fail(400,'invalid_pay_period');
 const {rows}=await pool.query("SELECT id,data->>'employeeId' employee_id,data->>'projectId' project_id,data->>'startAt' start_at,data->>'endAt' end_at,(data->>'minutes')::int minutes FROM timesheets WHERE organization_id=$1 AND status='completed' AND (data->>'startAt')::timestamptz >= $2 AND (data->>'endAt')::timestamptz <= $3 ORDER BY id LIMIT 1001",[a.org,new Date(start),new Date(end)]);
 if(rows.length>1000)throw fail(409,'export_limit');
 res.json({mode:'preview_only',start,end,rows,totalMinutes:rows.reduce((n,r)=>n+r.minutes,0)});
 }));
 router.get('/receipts',wrap(['forms','ads','crm','presales','support','hrms','hrms-private','lms','cms'],async(_req,res,a)=>{const {rows}=await pool.query('SELECT kind,source_key,result,created_at FROM siza_integration_receipts WHERE organization_id=$1 ORDER BY created_at DESC LIMIT 100',[a.org]);res.json(rows);}));
 return router;
}
