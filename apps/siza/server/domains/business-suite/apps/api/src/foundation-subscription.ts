import {Router} from 'express';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {evaluatePlanEntitlement} from '@saplings/sdk/entitlements';
import {WebhookService} from '@saplings/sdk/webhooks';
import {knownAuthorizationDomains,type Actor} from './foundation-policy.js';
const domainSchema=z.string().refine(d=>knownAuthorizationDomains.has(d)&&!['hrms-private','crm-all','presales-all','support-all','support-portal','export'].includes(d));
const eventSchema=z.object({eventId:z.string().uuid(),organizationId:z.string().uuid(),revision:z.number().int().min(1).max(2147483647),planKey:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),state:z.enum(['trial','active','grace','suspended','canceled'])}).strict();
const plansSchema=z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),z.array(domainSchema).max(100)).refine(p=>Object.keys(p).length>0&&Object.keys(p).length<=100);
export type BillingEvent=z.infer<typeof eventSchema>;
type Plans=z.infer<typeof plansSchema>;
export function enabledForEvent(event:BillingEvent,plans:Plans){
 if(!Object.hasOwn(plans,event.planKey))throw Error('unknown_plan');
 const domains=[...new Set(plans[event.planKey])].sort();
 const policy={capabilities:Object.fromEntries(domains.map(d=>[d,true])),quotas:{}};
 return domains.filter(domain=>evaluatePlanEntitlement(policy,event.state,domain).allowed);
}
export function createSubscriptionIngress(pool:Pool,env:NodeJS.ProcessEnv=process.env){
 const router=Router(),secret=env.SIZA_BILLING_SYNC_SECRET;
 let plans:Plans|undefined;
 if(secret||env.SIZA_BILLING_PLAN_DOMAINS){if(!secret||secret.length<32)throw Error('Billing sync requires a dedicated secret of at least 32 characters');plans=plansSchema.parse(JSON.parse(env.SIZA_BILLING_PLAN_DOMAINS??'{}'));}
 router.post('/',async(req,res)=>{
  if(!plans||!secret)return res.status(503).json({error:'billing_sync_not_configured'});
  const parsed=eventSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'invalid_billing_event'});
  const e=parsed.data,body=JSON.stringify(e),timestamp=Number(req.get('x-sapling-timestamp')),signature=req.get('x-sapling-signature')??'';
  if(!new WebhookService().verify(body,secret,timestamp,signature,300))return res.status(401).json({error:'invalid_signature'});
  let enabled:string[];try{enabled=enabledForEvent(e,plans);}catch{return res.status(400).json({error:'unknown_plan'});}
  const fingerprint=createHash('sha256').update(body).digest('hex');
  const c=await pool.connect().catch(()=>undefined);if(!c)return res.status(503).json({error:'billing_sync_unavailable'});
  try{
   await c.query('BEGIN');
   const org=await c.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[e.organizationId]);if(!org.rowCount){await c.query('ROLLBACK');return res.status(404).json({error:'organization_not_found'});}
   const receipt=(await c.query('SELECT organization_id,revision,fingerprint FROM siza_workspace_subscription_receipts WHERE event_id=$1',[e.eventId])).rows[0];
   if(receipt){await c.query('ROLLBACK');if(receipt.organization_id===e.organizationId&&receipt.revision===e.revision&&receipt.fingerprint===fingerprint)return res.json({duplicate:true});return res.status(409).json({error:'event_identity_conflict'});}
   const old=(await c.query('SELECT event_id,revision,fingerprint FROM siza_workspace_subscription_sync WHERE organization_id=$1',[e.organizationId])).rows[0];
   if(old&&e.revision<=old.revision){await c.query('ROLLBACK');if(e.revision===old.revision&&e.eventId===old.event_id&&fingerprint===old.fingerprint)return res.json({duplicate:true});return res.status(409).json({error:'stale_or_conflicting_revision'});}
   await c.query('INSERT INTO siza_workspace_subscription_receipts(event_id,organization_id,revision,fingerprint) VALUES($1,$2,$3,$4)',[e.eventId,e.organizationId,e.revision,fingerprint]);
   await c.query('INSERT INTO siza_workspace_subscription_sync(organization_id,event_id,revision,state,plan_key,fingerprint) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(organization_id) DO UPDATE SET event_id=EXCLUDED.event_id,revision=EXCLUDED.revision,state=EXCLUDED.state,plan_key=EXCLUDED.plan_key,fingerprint=EXCLUDED.fingerprint,updated_at=now()',[e.organizationId,e.eventId,e.revision,e.state,e.planKey,fingerprint]);
   await c.query('UPDATE organizations SET plan_key=$2,enabled_domains=$3::jsonb WHERE id=$1',[e.organizationId,e.planKey,JSON.stringify(enabled)]);
   await c.query("INSERT INTO audit_logs(organization_id,actor_id,action,resource,resource_id) VALUES($1,NULL,'billing.entitlements_synced','organizations',$1)",[e.organizationId]);
   await c.query('COMMIT');res.json({revision:e.revision,enabledDomains:enabled});
  }catch(error){await c.query('ROLLBACK');res.status((error as {code?:string}).code==='23505'?409:503).json({error:'billing_sync_failed'});}finally{c.release();}
 });
 return router;
}
export function createSubscriptionStatus(pool:Pool){
 const router=Router();router.get('/',async(_req,res)=>{const a=res.locals.actor as Actor;if(a?.role!=='admin')return res.status(403).json({error:'forbidden'});try{const {rows}=await pool.query('SELECT state,plan_key,revision,updated_at FROM siza_workspace_subscription_sync WHERE organization_id=$1',[a.org]);res.set('Cache-Control','no-store').json({planKey:a.planKey,enabledDomains:a.enabledDomains??[],sync:rows[0]??null});}catch{res.status(503).json({error:'billing_status_unavailable'});}});return router;
}
