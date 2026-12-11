import {Router} from 'express';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {can,canResource,canAccessAllRecords,type Actor} from './foundation-policy.js';
import {reportingWindow} from '@saplings/sdk/reporting';
const uuid=z.string().uuid(),currency=z.string().regex(/^[A-Z]{3}$/),money=z.number().int().min(0).max(1000000000);
const fail=(status:number,message:string)=>Object.assign(Error(message),{status});
async function atomic<T>(pool:Pool,fn:(c:PoolClient)=>Promise<T>){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function event(c:PoolClient,a:Actor,resource:string,id:string,action:string){
 await c.query('INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,action,resource,id]);
 await c.query('INSERT INTO siza_outbox(organization_id,actor_id,resource,resource_id,event_type) VALUES($1,$2,$3,$4,$5)',[a.org,a.sub,resource,id,action]);
}
export function createDomainActions(pool:Pool){
 const router=Router();
 const wrap=(domain:string,action:'read'|'write',fn:(req:any,res:any,a:Actor)=>Promise<unknown>)=>async(req:any,res:any)=>{const a=res.locals.actor as Actor;if(!can(a,domain,action))return res.status(403).json({error:'forbidden'});try{await fn(req,res,a);}catch(e){const v=e as {status?:number;message?:string;code?:string};res.status(e instanceof z.ZodError?400:v.code==='23505'?409:v.status??500).json({error:e instanceof z.ZodError?'invalid_request':v.code==='23505'?'conflict':v.status?v.message:'domain_unavailable'});}};
 router.post('/crm/leads/:id/convert',wrap('crm','write',async(req,res,a)=>{
 const id=uuid.parse(req.params.id),input=z.object({requestId:uuid,name:z.string().trim().min(1).max(256),amountMinor:money,currency}).strict().parse(req.body);
 const row=await atomic(pool,async c=>{
  const lead=(await c.query('SELECT * FROM leads WHERE organization_id=$1 AND id=$2 AND ($3::boolean OR record_owner_id=$4) FOR UPDATE',[a.org,id,canAccessAllRecords(a,'leads','write'),a.sub])).rows[0];
  if(!lead)throw fail(404,'lead_not_found');
  const existing=(await c.query('SELECT opportunity_id,request_id FROM siza_lead_conversions WHERE organization_id=$1 AND lead_id=$2',[a.org,id])).rows[0];
  if(existing){if(existing.request_id!==input.requestId)throw fail(409,'already_converted');return {id:existing.opportunity_id,replayed:true};}
  if(lead.status!=='qualified')throw fail(409,'qualification_required');
  const data={leadId:id,amountMinor:input.amountMinor,currency:input.currency,probability:20};
  const op=(await c.query("INSERT INTO opportunities(organization_id,record_owner_id,lead_id,name,stage,amount,metadata) VALUES($1,$2,$3,$4,'qualification',$5,$6) RETURNING id",[a.org,lead.record_owner_id,id,input.name,String(input.amountMinor),JSON.stringify({data,displayName:input.name,lifecycleStatus:'qualification'})])).rows[0];
  await c.query("UPDATE leads SET status='converted',metadata=jsonb_set(coalesce(metadata,'{}'::jsonb),'{lifecycleStatus}','\"converted\"'::jsonb) WHERE organization_id=$1 AND id=$2",[a.org,id]);
  await c.query('INSERT INTO siza_lead_conversions(organization_id,lead_id,opportunity_id,request_id) VALUES($1,$2,$3,$4)',[a.org,id,op.id,input.requestId]);
  await event(c,a,'opportunities',op.id,'crm.lead_converted');return {id:op.id,replayed:false};
 });res.json(row);
 }));
 router.post('/presales/proposals/:id/handoff',wrap('presales','write',async(req,res,a)=>{
 const id=uuid.parse(req.params.id);
 if(a.role!=='admin'||!can(a,'crm','write'))throw fail(403,'commercial_approval_required');
 const row=await atomic(pool,async c=>{
  await c.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[a.org]);
  const proposal=(await c.query('SELECT * FROM proposals WHERE organization_id=$1 AND id=$2 FOR UPDATE',[a.org,id])).rows[0];
  if(!proposal)throw fail(404,'proposal_not_found');
  if(proposal.status==='completed'&&proposal.data?.handoffAt)return {id,opportunityId:proposal.data.opportunityId,replayed:true};
  if(proposal.status!=='approved')throw fail(409,'approved_proposal_required');
  const opportunity=(await c.query('SELECT * FROM opportunities WHERE organization_id=$1 AND id=$2 FOR UPDATE',[a.org,proposal.data.opportunityId])).rows[0];
  if(!opportunity||opportunity.stage!=='negotiation')throw fail(409,'negotiation_required');
  if(opportunity.metadata?.data?.currency!==proposal.data.currency||Number(opportunity.metadata?.data?.amountMinor)!==Number(proposal.data.amountMinor))throw fail(409,'commercial_terms_mismatch');
  const data={...proposal.data,handoffAt:new Date().toISOString(),handoffBy:a.sub};
  await c.query("UPDATE proposals SET status='completed',data=$3,updated_at=now() WHERE organization_id=$1 AND id=$2",[a.org,id,JSON.stringify(data)]);
  await c.query("UPDATE opportunities SET stage='won',metadata=jsonb_set(coalesce(metadata,'{}'::jsonb),'{lifecycleStatus}','\"won\"'::jsonb) WHERE organization_id=$1 AND id=$2",[a.org,opportunity.id]);
  await event(c,a,'proposals',id,'presales.handoff');await event(c,a,'opportunities',opportunity.id,'crm.won');
  return {id,opportunityId:opportunity.id,replayed:false};
 });res.json(row);
 }));
 router.get('/wfm/coverage',wrap('wfm','read',async(req,res,a)=>{
 const end=Date.now()+7*86400000,w=reportingWindow(Number(req.query.start??Date.now()),Number(req.query.end??end));
 const {rows}=await pool.query("SELECT r.id,r.name,r.data, (SELECT count(DISTINCT s.data->>'employeeId')::int FROM workforce_shifts s WHERE s.organization_id=r.organization_id AND s.status IN ('approved','completed') AND (s.data->>'startAt')::timestamptz<=(r.data->>'startAt')::timestamptz AND (s.data->>'endAt')::timestamptz>=(r.data->>'endAt')::timestamptz) assigned_count FROM coverage_requirements r WHERE r.organization_id=$1 AND r.status='active' AND (r.data->>'startAt')::timestamptz >= $2 AND (r.data->>'startAt')::timestamptz < $3 ORDER BY (r.data->>'startAt')::timestamptz LIMIT 100",[a.org,new Date(w.start),new Date(w.end)]);
 res.json(rows.map(r=>({id:r.id,name:r.name,startAt:r.data.startAt,endAt:r.data.endAt,requiredCount:r.data.requiredCount,assignedCount:r.assigned_count,shortfall:Math.max(0,Number(r.data.requiredCount)-r.assigned_count),skillConstraintNotEvaluated:!!r.data.skill})));
 }));
 router.get('/hrms/leave-summary',wrap('hrms','read',async(req,res,a)=>{
 if(!can(a,'hrms-private','read'))throw fail(403,'private_hr_scope_required');
 const year=z.coerce.number().int().min(2000).max(2100).parse(req.query.year??new Date().getUTCFullYear());
 const {rows}=await pool.query("SELECT employee_id,metadata->'data'->>'leaveType' leave_type,sum((end_date::date-start_date::date)+1)::int used_days FROM leave_requests WHERE organization_id=$1 AND status IN ('approved','completed') AND start_date >= $2 AND end_date <= $3 GROUP BY employee_id,metadata->'data'->>'leaveType' LIMIT 500",[a.org,year+'-01-01',year+'-12-31']);res.json(rows);
 }));
 router.get('/crm/forecast',wrap('crm','read',async(_req,res,a)=>{
 const {rows}=await pool.query("SELECT stage,metadata->'data'->>'currency' currency,count(*)::int count,sum((metadata->'data'->>'amountMinor')::numeric) amount_minor,sum((metadata->'data'->>'amountMinor')::numeric*(metadata->'data'->>'probability')::numeric/100) weighted_minor FROM opportunities WHERE organization_id=$1 AND ($2::boolean OR record_owner_id=$3) AND stage NOT IN ('won','lost') GROUP BY stage,metadata->'data'->>'currency'",[a.org,canAccessAllRecords(a,'opportunities','read'),a.sub]);res.json(rows);
 }));
 router.post('/ads/campaigns/:id/measure',wrap('ads','write',async(req,res,a)=>{
 const id=uuid.parse(req.params.id),input=z.object({requestId:uuid,kind:z.enum(['impression','click','conversion']),costMinor:money.default(0)}).strict().parse(req.body);
 const result=await atomic(pool,async c=>{
  const campaign=(await c.query('SELECT * FROM campaigns WHERE organization_id=$1 AND id=$2 FOR UPDATE',[a.org,id])).rows[0];if(!campaign)throw fail(404,'campaign_not_found');
  const existing=(await c.query('SELECT * FROM siza_ad_measurements WHERE organization_id=$1 AND request_id=$2',[a.org,input.requestId])).rows[0];if(existing){if(existing.campaign_id!==id||existing.kind!==input.kind||existing.cost_minor!==input.costMinor)throw fail(409,'request_conflict');return {id:existing.id,replayed:true};}
  if(campaign.status!=='running'||campaign.metadata?.provider!=='mock'||Date.now()<Date.parse(campaign.metadata.data.startAt)||Date.now()>=Date.parse(campaign.metadata.data.endAt))throw fail(409,'mock_campaign_not_running');
  const total=Number((await c.query('SELECT coalesce(sum(cost_minor),0) AS total FROM siza_ad_measurements WHERE organization_id=$1 AND campaign_id=$2',[a.org,id])).rows[0].total);
  if(total+input.costMinor>Number(campaign.metadata.data.budgetMinor))throw fail(409,'mock_budget_exceeded');
  const row=(await c.query('INSERT INTO siza_ad_measurements(organization_id,campaign_id,request_id,kind,cost_minor) VALUES($1,$2,$3,$4,$5) RETURNING id',[a.org,id,input.requestId,input.kind,input.costMinor])).rows[0];return {id:row.id,replayed:false,mode:'mock'};
 });res.status(202).json(result);
 }));
 router.get('/ads/campaigns/:id/report',wrap('ads','read',async(req,res,a)=>{
 const id=uuid.parse(req.params.id);const campaign=(await pool.query('SELECT metadata FROM campaigns WHERE organization_id=$1 AND id=$2',[a.org,id])).rows[0];if(!campaign)throw fail(404,'campaign_not_found');
 const end=Date.now(),window=reportingWindow(Number(req.query.start??end-30*86400000),Number(req.query.end??end));
 const {rows}=await pool.query('SELECT kind,count(*)::int count,sum(cost_minor) cost_minor FROM siza_ad_measurements WHERE organization_id=$1 AND campaign_id=$2 AND created_at >= $3 AND created_at < $4 GROUP BY kind',[a.org,id,new Date(window.start),new Date(window.end)]);res.json({mode:'mock',currency:campaign.metadata?.data?.currency,rows});
 }));
 return router;
}
