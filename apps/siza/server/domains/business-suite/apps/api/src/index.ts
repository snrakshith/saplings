import rateLimit from 'express-rate-limit';
import { createBusinessRouter, verifyReferences, recordWhere, legacyResponse, validateEmployeeWrite } from './business-routes.js';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import {createIntegrationRouter} from './integration-routes.js';
import {createDomainActions} from './domain-actions.js';
import {domainContract} from './domain-contracts.js';
import {createSupportRouter,startSlaWorker} from './support-routes.js';
import {createSubscriptionIngress,createSubscriptionStatus} from './foundation-subscription.js';
import {createEventIngress} from './foundation-ingress.js';
import {verifyApprovalCheck} from '../../../../../src/approval-check.cjs';
import { makeIdentityVerifier } from './foundation-identity.js';
import { createMembershipRouter } from './foundation-members.js';
import { membershipAuth } from './foundation-auth.js';
import { can, canResource, canViewInboxEvent, ownedResources } from './foundation-policy.js';
import { appendEvent, startOutbox, replayDeadEvent } from './foundation-events.js';
import { z } from 'zod';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { and, eq } from 'drizzle-orm';
import * as schema from './schema.js';
const verifyIdentity=makeIdentityVerifier();
if(!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool=new Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:3000,query_timeout:15000});
const db=drizzle(pool,{schema});
const app=express();
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(cors());app.use(express.json({limit:'1mb'}));
app.get('/health',async(_req,res)=>{try{await pool.query('SELECT 1 FROM organizations LIMIT 1');res.set('Cache-Control','no-store').json({status:'ok'});}catch{res.status(503).json({status:'database_unavailable'});}});
const resources=['campaigns','content_assets','audiences','marketing_events','jobs','candidates','employees','leave_requests','performance_reviews','training_courses','training_enrollments','contacts','leads','opportunities','quotes','contracts','customers','onboardings','tickets','sla_policies','feedback','renewals','tasks','activities'] as const;
const fields:Record<string,string[]>={
 campaigns:['name','channel','status','budget'],content_assets:['title','kind','status','url'],audiences:['name','description','segment'],marketing_events:['contactId','campaignId','eventType','value'],jobs:['title','department','status','location'],candidates:['name','email','jobId','stage'],employees:['name','email','department','status','managerId'],leave_requests:['employeeId','startDate','endDate','status'],performance_reviews:['employeeId','period','rating','notes'],training_courses:['title','description','status'],training_enrollments:['employeeId','courseId','status'],contacts:['name','email','company','source'],leads:['contactId','source','status','score'],opportunities:['leadId','name','stage','amount'],quotes:['opportunityId','status','amount','validUntil'],contracts:['opportunityId','status','signedAt'],customers:['name','email','company','status'],onboardings:['customerId','status','ownerId'],tickets:['customerId','subject','priority','status'],sla_policies:['name','priority','responseHours','resolutionHours'],feedback:['customerId','rating','comment'],renewals:['customerId','dueDate','amount','status'],tasks:['title','ownerId','status','dueDate'],activities:['entityType','entityId','description','actorId']};
type Actor=import('./foundation-policy.js').Actor;
app.use('/internal/workspace-events',createEventIngress(pool));
// Not mapped by the public gateway; signed CMS-specific local membership read.
app.post('/internal/cms-approval',async(req,res)=>{
 const parsed=z.object({organizationId:z.string().uuid(),actorId:z.string().uuid(),timestamp:z.number().int().safe()}).strict().safeParse(req.body);
 if(!parsed.success||!verifyApprovalCheck(process.env.SIZA_EVENT_KEY_CMS,parsed.data,req.get('x-siza-approval-signature')))return res.status(401).json({error:'invalid_signature'});
 try{const {rows}=await pool.query("SELECT 1 FROM users u JOIN organizations o ON o.id=u.organization_id WHERE u.id=$1 AND u.organization_id=$2 AND NOT u.disabled AND u.role='admin' AND o.enabled_domains ? 'cms'",[parsed.data.actorId,parsed.data.organizationId]);return res.set('Cache-Control','no-store').status(rows.length?200:403).json({allowed:!!rows.length});}catch{return res.status(503).json({error:'approval_authority_unavailable'});}
});
// Trusted billing bridge only, authenticated with the dedicated signed envelope, not a workspace bearer.
app.use('/api/workspace/billing-sync',createSubscriptionIngress(pool));
app.use('/api',membershipAuth(pool,verifyIdentity));
app.use('/api/workspace/subscription',createSubscriptionStatus(pool));
app.use('/api/integrations',createIntegrationRouter(pool));
app.use('/api/domain',createDomainActions(pool));
app.use('/api/support',createSupportRouter(pool));
app.use('/api/v2',createBusinessRouter(pool));
app.use('/api/workspace/members',createMembershipRouter(pool));
app.get('/api/me',(_req,res)=>{res.set('Cache-Control','no-store').json(res.locals.actor);});
app.get('/api/workspace/member-check/:id',async(req,res)=>{
 const actor=res.locals.actor as Actor,id=z.string().uuid().safeParse(req.params.id);
 if(!can(actor,'lms','write')||!id.success)return res.status(403).json({error:'forbidden'});
 try{const {rows}=await pool.query("SELECT u.id FROM users u WHERE u.organization_id=$1 AND u.id=$2 AND NOT u.disabled AND (u.role='admin' OR EXISTS(SELECT 1 FROM siza_domain_grants g WHERE g.organization_id=u.organization_id AND g.user_id=u.id AND g.domain='lms' AND g.access IN ('read','write')) OR EXISTS(SELECT 1 FROM siza_workspace_team_members m JOIN siza_workspace_teams t ON t.organization_id=m.organization_id AND t.id=m.team_id WHERE m.organization_id=u.organization_id AND m.user_id=u.id AND t.grants->>'lms' IN ('read','write')))",[actor.org,id.data]);if(!rows.length)return res.status(404).json({error:'member_not_found'});res.json({id:id.data,organizationId:actor.org});}catch{return res.status(503).json({error:'membership_unavailable'});}
});
app.get('/api/workspace/outbox',async(_req,res)=>{
 const actor=res.locals.actor as Actor;if(actor.role!=='admin')return res.status(403).json({error:'forbidden'});
 try{const {rows}=await pool.query('SELECT id,resource,resource_id,event_type,attempts,dead_at FROM siza_outbox WHERE organization_id=$1 AND dead_at IS NOT NULL AND delivered_at IS NULL ORDER BY dead_at DESC LIMIT 100',[actor.org]);res.json(rows);}catch{return res.status(503).json({error:'outbox_unavailable'});}
});
app.get('/api/workspace/notifications',async(_req,res)=>{
 const actor=res.locals.actor as Actor;
 try{const {rows}=await pool.query('SELECT id,resource,resource_id,event_type,created_at,read_at FROM siza_workspace_notifications WHERE organization_id=$1 AND recipient_id=$2 ORDER BY created_at DESC,id DESC LIMIT 100',[actor.org,actor.sub]);res.json(rows.filter(row=>canViewInboxEvent(actor,row.resource)));}
 catch{res.status(503).json({error:'inbox_unavailable'});}
});
app.put('/api/workspace/notifications/:id/read',async(req,res)=>{
 const a=res.locals.actor as Actor,id=z.string().uuid().safeParse(req.params.id);if(!id.success)return res.status(400).json({error:'invalid_notification'});
 try{const {rows}=await pool.query('SELECT resource FROM siza_workspace_notifications WHERE organization_id=$1 AND recipient_id=$2 AND id=$3',[a.org,a.sub,id.data]);if(!rows.length||!canViewInboxEvent(a,rows[0].resource))return res.status(404).json({error:'not_found'});const result=await pool.query('UPDATE siza_workspace_notifications SET read_at=coalesce(read_at,now()) WHERE organization_id=$1 AND recipient_id=$2 AND id=$3 RETURNING read_at',[a.org,a.sub,id.data]);if(!result.rowCount)return res.status(404).json({error:'not_found'});res.json(result.rows[0]);}catch{return res.status(503).json({error:'inbox_unavailable'});}
});
app.post('/api/workspace/outbox/:id/replay',async(req,res)=>{
 const actor=res.locals.actor as Actor;
 if(actor.role!=='admin')return res.status(403).json({error:'forbidden'});
 const id=z.string().uuid().safeParse(req.params.id);
 if(!id.success)return res.status(400).json({error:'invalid_event'});
 try{const replayed=await replayDeadEvent(pool,actor,id.data);if(!replayed)return res.status(404).json({error:'not_found'});res.status(202).json({status:'queued'});}
 catch{res.status(503).json({error:'outbox_unavailable'});}
});
app.get('/api/:resource',async(req,res)=>{try{const name=req.params.resource;if(!['GET','HEAD'].includes(req.method)&&(name==='tickets'||domainContract(name)))return res.status(409).json({error:'use_v2_domain_workflow'});if(!resources.includes(name as any))return res.status(404).json({error:'unknown resource'});const actor=res.locals.actor as Actor;if(!canResource(actor,name,'read'))return res.status(403).json({error:'forbidden'});const table=(schema as any)[name];const rows=await db.select().from(table).where(recordWhere(actor,name,table,'read')).limit(100);res.json(rows.map(row=>legacyResponse(actor,name,row)))}catch(e){console.error(e);res.status(500).json({error:'internal_error'})}});
app.post('/api/:resource',async(req,res)=>{try{const name=req.params.resource;if(!['GET','HEAD'].includes(req.method)&&(name==='tickets'||domainContract(name)))return res.status(409).json({error:'use_v2_domain_workflow'});if(!resources.includes(name as any))return res.status(404).json({error:'unknown resource'});const actor=res.locals.actor as Actor;if(!canResource(actor,name,'write'))return res.status(403).json({error:'forbidden'});const body=z.record(z.unknown()).parse(req.body);const allowed=fields[name];const data=Object.fromEntries(Object.entries(body).filter(([k,v])=>allowed.includes(k)&&typeof v==='string'));if(!Object.keys(data).length)return res.status(400).json({error:'provide at least one valid field'});const table=(schema as any)[name];const record=await db.transaction(async tx=>{validateEmployeeWrite(actor,name,data);await verifyReferences(tx,actor,name,data,req.get('authorization'));const [row]=await tx.insert(table).values({...data,organizationId:actor.org,...(ownedResources.has(name)?{recordOwnerId:actor.sub}:{})}).returning() as any[];await appendEvent(tx,actor,name,row.id,'create');return row;});res.status(201).json(legacyResponse(actor,name,record))}catch(e){console.error(e);res.status(400).json({error:'invalid_request'})}});
app.patch('/api/:resource/:id',async(req,res)=>{try{const name=req.params.resource;if(!['GET','HEAD'].includes(req.method)&&(name==='tickets'||domainContract(name)))return res.status(409).json({error:'use_v2_domain_workflow'});if(!resources.includes(name as any))return res.status(404).json({error:'unknown resource'});const actor=res.locals.actor as Actor;if(!canResource(actor,name,'write'))return res.status(403).json({error:'forbidden'});const id=z.string().uuid().parse(req.params.id);const body=z.record(z.unknown()).parse(req.body);const data=Object.fromEntries(Object.entries(body).filter(([k,v])=>fields[name].includes(k)&&typeof v==='string'));if(!Object.keys(data).length)return res.status(400).json({error:'empty update'});const table=(schema as any)[name];const record=await db.transaction(async tx=>{validateEmployeeWrite(actor,name,data);await verifyReferences(tx,actor,name,data,req.get('authorization'));const [row]=await tx.update(table).set(data).where(and(eq(table.id,id),recordWhere(actor,name,table,'write'))).returning() as any[];if(row)await appendEvent(tx,actor,name,id,'update');return row;});if(!record)return res.status(404).json({error:'not_found'});res.json(legacyResponse(actor,name,record))}catch(e){console.error(e);res.status(400).json({error:'invalid_request'})}});
startOutbox(pool);startSlaWorker(pool);
app.listen(Number(process.env.PORT||4000),process.env.HOST||'127.0.0.1',()=>console.log('Sapling API listening'));
