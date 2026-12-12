import {randomUUID,createHash} from 'node:crypto';
import {pgTransaction,type PgPool,type PgQuery} from './postgres-repository.js';
import {InputError} from '../../input.js';
import {runtimePlan} from '../../delivery/runtime-plans.js';
import {inventoryQuery,inventoryPage} from '../../delivery/runtime-inventory.js';
import {runtimeDashboard} from '../../delivery/runtime-dashboard.js';
import {mobileProfileInput,decodeMobileProfile,sameMobileProfile,requireMobileProfile} from '../../flow/mobile-project-profile.js';
import {admitRuntimePlan} from '../../delivery/runtime-admission.js';
import {enforceRuntimeQuota} from '../../delivery/runtime-quota.js';
import type {RuntimeRepository} from '../../delivery/runtime-repository.js';
import {runtimeDomain,type RuntimeInventoryQuery,type RuntimeScope,type RuntimeDomain,type RuntimeOperation,type RuntimePlan,type RuntimeStatus} from '../../../shared/runtime-operations.js';
const t='console_pg_runtime_operations',w='project_id=$1 AND tenant_id=$2 AND environment=$3',clock='floor(extract(epoch FROM clock_timestamp())*1000)::bigint';
const k=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment];
const decode=(r:Record<string,unknown>):RuntimeOperation=>({id:String(r.id),plan:r.plan as RuntimePlan,status:r.status as RuntimeStatus,revision:Number(r.revision),requestedBy:String(r.requested_by),approvedBy:r.approved_by===null?null:String(r.approved_by),createdAt:Number(r.created_at),updatedAt:Number(r.updated_at),outcome:r.outcome===null?null:String(r.outcome)});
async function lock(c:PgQuery,s:RuntimeScope){
 if(!(await c.query('SELECT id FROM console_pg_tenants WHERE project_id=$1 AND id=$2 FOR UPDATE',k(s).slice(0,2))).rows.length)throw new InputError('Tenant not found.',404);
}
async function row(c:PgQuery,s:RuntimeScope,d:RuntimeDomain,id:string,forUpdate=false){
 const r=(await c.query('SELECT * FROM '+t+' WHERE '+w+' AND domain=$4 AND id=$5'+(forUpdate?' FOR UPDATE':''),[...k(s),d,id])).rows[0];
 if(!r)throw new InputError('Operation not found.',404);return r;
}
async function event(c:PgQuery,s:RuntimeScope,op:RuntimeOperation,actor:string){
 await c.query('INSERT INTO console_pg_runtime_events(project_id,tenant_id,environment,id,revision,status,actor,at) VALUES($1,$2,$3,$4,$5,$6,$7,'+clock+')',[...k(s),op.id,op.revision,op.status,actor]);
}
export class PostgresRuntimeRepository implements RuntimeRepository {
 constructor(private readonly pool:PgPool){}
 async get(s:RuntimeScope,d:RuntimeDomain,id:string){return decode(await row(this.pool,s,d,id));}
 async list(s:RuntimeScope,d:RuntimeDomain){return (await this.pool.query('SELECT * FROM '+t+' WHERE '+w+' AND domain=$4 ORDER BY created_at DESC,id DESC LIMIT 100',[...k(s),d])).rows.map(decode);}
 async page(s:RuntimeScope,d:RuntimeDomain,query:RuntimeInventoryQuery){
  const q=inventoryQuery(d,query),args:(string|number)[]=[...k(s),d];
  let sql='SELECT * FROM '+t+' WHERE '+w+' AND domain=$4';
  const bind=(value:string|number)=>{args.push(value);return '
  const counts:Record<RuntimeStatus,number>={proposed:0,approved:0,cancelled:0,running:0,succeeded:0,failed:0,unknown:0};
  for(const r of (await this.pool.query('SELECT status,count(*) AS count FROM '+t+' WHERE '+w+' AND domain=$4 GROUP BY status',[...k(s),d])).rows)if(Object.hasOwn(counts,String(r.status)))counts[r.status as RuntimeStatus]=Number(r.count);
  return counts;
 }
 private async mobileProfile(c:PgQuery,s:RuntimeScope,id:string){
  const row=(await c.query('SELECT profile,created_at,created_by FROM console_pg_mobile_profiles WHERE '+w+' AND id=$4',[...k(s),id])).rows[0];
  return row?decodeMobileProfile(row):null;
 }
 async mobileProfiles(s:RuntimeScope){return (await this.pool.query('SELECT profile,created_at,created_by FROM console_pg_mobile_profiles WHERE '+w+' ORDER BY id LIMIT 100',k(s))).rows.map(decodeMobileProfile);}
 async createMobileProfile(s:RuntimeScope,actor:string,raw:unknown){
  const profile=mobileProfileInput(raw);
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const existing=await this.mobileProfile(c,s,profile.id);
   if(existing){if(!sameMobileProfile(existing,profile))throw new InputError('Mobile profile identity already exists.',409);return existing;}
   if(Number((await c.query('SELECT count(*) AS n FROM console_pg_mobile_profiles WHERE '+w,k(s))).rows[0]?.n)>=100)throw new InputError('Mobile profile limit exceeded.',409);
   const row=(await c.query('INSERT INTO console_pg_mobile_profiles(project_id,tenant_id,environment,id,profile,created_at,created_by) VALUES($1,$2,$3,$4,$5::jsonb,'+clock+',$6) RETURNING profile,created_at,created_by',[...k(s),profile.id,JSON.stringify(profile),actor])).rows[0];
   if(!row)throw new InputError('Mobile profile unavailable.',503);
   return decodeMobileProfile(row);
  });
 }
 async dashboard(s:RuntimeScope,d:RuntimeDomain){
  const r=(await this.pool.query("WITH counts AS (SELECT plan->>'kind' AS kind,status,count(*) AS count FROM "+t+" WHERE "+w+" AND domain=$4 GROUP BY kind,status), activity AS (SELECT e.id,e.revision,e.status,e.actor,e.at,o.plan->>'kind' AS kind,o.plan->>'name' AS name FROM console_pg_runtime_events e JOIN "+t+" o ON o.project_id=e.project_id AND o.tenant_id=e.tenant_id AND o.environment=e.environment AND o.id=e.id WHERE e.project_id=$1 AND e.tenant_id=$2 AND e.environment=$3 AND o.domain=$4 ORDER BY e.at DESC,e.id DESC,e.revision DESC LIMIT 100) SELECT COALESCE((SELECT jsonb_agg(c ORDER BY c.kind,c.status) FROM counts c),'[]'::jsonb) AS counts,COALESCE((SELECT jsonb_agg(a ORDER BY a.at DESC,a.id DESC,a.revision DESC) FROM activity a),'[]'::jsonb) AS activity",[...k(s),d])).rows[0];
  if(!r||!Array.isArray(r.counts)||!Array.isArray(r.activity))throw new InputError('Dashboard unavailable.',503);
  return runtimeDashboard(d,r.counts,r.activity);
 }
 async history(s:RuntimeScope,d:RuntimeDomain,id:string){
  await row(this.pool,s,d,id);
  return (await this.pool.query('SELECT revision,status,actor,at FROM console_pg_runtime_events WHERE '+w+' AND id=$4 ORDER BY revision',[...k(s),id])).rows.map(r=>({...r,revision:Number(r.revision),at:Number(r.at)}));
 }
 async request(s:RuntimeScope,d:RuntimeDomain,actor:string,idem:unknown,raw:unknown){
  if(typeof idem!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(idem))throw new InputError('Valid idempotency key required.');
  const plan=runtimePlan(raw,s);if(runtimeDomain(plan.kind)!==d)throw new InputError('Wrong domain.');
  const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const old=(await c.query('SELECT * FROM '+t+' WHERE '+w+' AND requested_by=$4 AND idem=$5',[...k(s),actor,idem])).rows[0];
   if(old){if(old.digest!==digest||old.domain!==d)throw new InputError('Idempotency conflict.',409);return decode(old);}
   const active=Number((await c.query("SELECT count(*) AS n FROM "+t+" WHERE "+w+" AND status IN ('proposed','approved','running','unknown')",k(s))).rows[0]?.n);
   const lifecycle=['backup','restore','resize','rotate','delete'].includes(plan.kind);
   const relevant=lifecycle
    ?await c.query("SELECT * FROM "+t+" WHERE "+w+" AND domain=$4 AND status IN ('proposed','approved','running','unknown','succeeded') AND (id=$5 OR plan->'spec'->>'resourceId'=$5 OR id=$6 OR (plan->>'kind'='database' AND plan->>'name'=$7) OR (plan->>'kind'='restore' AND plan->'spec'->>'targetName'=$7))",[...k(s),d,plan.spec.resourceId,plan.spec.backupId??'',plan.spec.targetName??''])
    :await c.query("SELECT * FROM "+t+" WHERE "+w+" AND domain=$4 AND status IN ('proposed','approved','running','unknown','succeeded') AND ((plan->>'kind'=$5 AND plan->>'name'=$6) OR ($5='database' AND plan->>'kind'='restore' AND plan->'spec'->>'targetName'=$6))",[...k(s),d,plan.kind,plan.name]);
   if(plan.kind==='mobile'&&typeof plan.spec.profileId==='string')requireMobileProfile(plan,await this.mobileProfile(c,s,plan.spec.profileId));
   const existing=relevant.rows.map(decode);
   admitRuntimePlan(plan,existing,active);
   const reservations=(await c.query("SELECT * FROM "+t+" WHERE "+w+" AND status IN ('proposed','approved','running','unknown','succeeded') AND plan->>'kind' IN ('container','database','resize','restore','scheduled-job','mobile')",k(s))).rows.map(decode);
   enforceRuntimeQuota(reservations,plan);
   const result=(await c.query("INSERT INTO "+t+"(project_id,tenant_id,environment,id,domain,idem,digest,plan,status,revision,requested_by,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'proposed',1,$9,"+clock+","+clock+") RETURNING *",[...k(s),randomUUID(),d,idem,digest,JSON.stringify(plan),actor])).rows[0];
   if(!result)throw Error('Insert failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async transition(s:RuntimeScope,d:RuntimeDomain,id:string,expected:unknown,actor:string,action:'approve'|'cancel'){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);const r=await row(c,s,d,id,true),rev=Number(r.revision);
   if(!Number.isSafeInteger(expected)||expected!==rev)throw new InputError('Operation revision changed.',409);
   if(action==='approve'&&(r.status!=='proposed'||r.requested_by===actor))throw new InputError('Independent approval required.',409);
   if(action==='cancel'&&!['proposed','approved'].includes(String(r.status)))throw new InputError('Only undispatched work can be cancelled.',409);
   const result=(await c.query('UPDATE '+t+' SET status=$6,revision=revision+1,approved_by=$7,updated_at='+clock+' WHERE '+w+' AND domain=$4 AND id=$5 RETURNING *',[...k(s),d,id,action==='approve'?'approved':'cancelled',action==='approve'?actor:r.approved_by])).rows[0];
   if(!result)throw Error('Transition failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async claim(s:RuntimeScope,d:RuntimeDomain,worker:string){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const expired=(await c.query("UPDATE "+t+" SET status='unknown',revision=revision+1,outcome='lease-expired',lease_token=NULL,lease_until=NULL,updated_at="+clock+" WHERE "+w+" AND domain=$4 AND status='running' AND lease_until<="+clock+" RETURNING *",[...k(s),d])).rows;
   for(const r of expired)await event(c,s,decode(r),worker);
   const r=(await c.query("SELECT id FROM "+t+" WHERE "+w+" AND domain=$4 AND status='approved' ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",[...k(s),d])).rows[0];
   if(!r)return null;
   const token=randomUUID();
   const result=(await c.query("UPDATE "+t+" SET status='running',revision=revision+1,lease_token=$6,lease_until="+clock+"+60000,updated_at="+clock+" WHERE "+w+" AND domain=$4 AND id=$5 RETURNING *",[...k(s),d,r.id,token])).rows[0];
   if(!result)throw Error('Claim failed.');const operation=decode(result);await event(c,s,operation,worker);return {operation,token};
  });
 }
 async heartbeat(s:RuntimeScope,d:RuntimeDomain,id:string,token:string){
  return (await this.pool.query('UPDATE '+t+' SET lease_until='+clock+'+60000 WHERE '+w+" AND domain=$4 AND id=$5 AND status='running' AND lease_token=$6 AND lease_until>"+clock,[...k(s),d,id,token])).rowCount===1;
 }
 async reconcile(s:RuntimeScope,d:RuntimeDomain,id:string,expected:number,actor:string,status:'succeeded'|'failed'){
  if(!['succeeded','failed'].includes(status))throw new InputError('Invalid reconciliation outcome.');
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const r=await row(c,s,d,id,true);
   if(r.status!=='unknown'||Number(r.revision)!==expected||r.requested_by===actor)throw new InputError('Current unknown operation and independent reconciler required.',409);
   const result=(await c.query('UPDATE '+t+' SET status=$6,revision=revision+1,outcome=$7,updated_at='+clock+' WHERE '+w+' AND domain=$4 AND id=$5 RETURNING *',[...k(s),d,id,status,'reconciled-'+status])).rows[0];
   if(!result)throw Error('Reconciliation failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async settle(s:RuntimeScope,d:RuntimeDomain,id:string,token:string,worker:string,status:'succeeded'|'failed'|'unknown'){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const result=(await c.query('UPDATE '+t+' SET status=$7,revision=revision+1,outcome=$7,updated_at='+clock+",lease_token=NULL,lease_until=NULL WHERE "+w+" AND domain=$4 AND id=$5 AND status='running' AND lease_token=$6 AND lease_until>"+clock+' RETURNING *',[...k(s),d,id,token,status])).rows[0];
   if(!result)throw new InputError('Worker lease expired or fenced.',409);const op=decode(result);await event(c,s,op,worker);return op;
  });
 }
}
+args.length;};
  if(q.kind)sql+=" AND plan->>'kind'="+bind(q.kind);
  if(q.status)sql+=' AND status='+bind(q.status);
  if(q.before){const at=bind(q.before.at),id=bind(q.before.id);sql+=' AND (created_at < '+at+' OR (created_at = '+at+' AND id < '+id+'))';}
  return inventoryPage((await this.pool.query(sql+' ORDER BY created_at DESC,id DESC LIMIT 101',args)).rows.map(decode));
 }
 async summary(s:RuntimeScope,d:RuntimeDomain){
  const counts:Record<RuntimeStatus,number>={proposed:0,approved:0,cancelled:0,running:0,succeeded:0,failed:0,unknown:0};
  for(const r of (await this.pool.query('SELECT status,count(*) AS count FROM '+t+' WHERE '+w+' AND domain=$4 GROUP BY status',[...k(s),d])).rows)if(Object.hasOwn(counts,String(r.status)))counts[r.status as RuntimeStatus]=Number(r.count);
  return counts;
 }
 private async mobileProfile(c:PgQuery,s:RuntimeScope,id:string){
  const row=(await c.query('SELECT profile,created_at,created_by FROM console_pg_mobile_profiles WHERE '+w+' AND id=$4',[...k(s),id])).rows[0];
  return row?decodeMobileProfile(row):null;
 }
 async mobileProfiles(s:RuntimeScope){return (await this.pool.query('SELECT profile,created_at,created_by FROM console_pg_mobile_profiles WHERE '+w+' ORDER BY id LIMIT 100',k(s))).rows.map(decodeMobileProfile);}
 async createMobileProfile(s:RuntimeScope,actor:string,raw:unknown){
  const profile=mobileProfileInput(raw);
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const existing=await this.mobileProfile(c,s,profile.id);
   if(existing){if(!sameMobileProfile(existing,profile))throw new InputError('Mobile profile identity already exists.',409);return existing;}
   if(Number((await c.query('SELECT count(*) AS n FROM console_pg_mobile_profiles WHERE '+w,k(s))).rows[0]?.n)>=100)throw new InputError('Mobile profile limit exceeded.',409);
   const row=(await c.query('INSERT INTO console_pg_mobile_profiles(project_id,tenant_id,environment,id,profile,created_at,created_by) VALUES($1,$2,$3,$4,$5::jsonb,'+clock+',$6) RETURNING profile,created_at,created_by',[...k(s),profile.id,JSON.stringify(profile),actor])).rows[0];
   if(!row)throw new InputError('Mobile profile unavailable.',503);
   return decodeMobileProfile(row);
  });
 }
 async dashboard(s:RuntimeScope,d:RuntimeDomain){
  const r=(await this.pool.query("WITH counts AS (SELECT plan->>'kind' AS kind,status,count(*) AS count FROM "+t+" WHERE "+w+" AND domain=$4 GROUP BY kind,status), activity AS (SELECT e.id,e.revision,e.status,e.actor,e.at,o.plan->>'kind' AS kind,o.plan->>'name' AS name FROM console_pg_runtime_events e JOIN "+t+" o ON o.project_id=e.project_id AND o.tenant_id=e.tenant_id AND o.environment=e.environment AND o.id=e.id WHERE e.project_id=$1 AND e.tenant_id=$2 AND e.environment=$3 AND o.domain=$4 ORDER BY e.at DESC,e.id DESC,e.revision DESC LIMIT 100) SELECT COALESCE((SELECT jsonb_agg(c ORDER BY c.kind,c.status) FROM counts c),'[]'::jsonb) AS counts,COALESCE((SELECT jsonb_agg(a ORDER BY a.at DESC,a.id DESC,a.revision DESC) FROM activity a),'[]'::jsonb) AS activity",[...k(s),d])).rows[0];
  if(!r||!Array.isArray(r.counts)||!Array.isArray(r.activity))throw new InputError('Dashboard unavailable.',503);
  return runtimeDashboard(d,r.counts,r.activity);
 }
 async history(s:RuntimeScope,d:RuntimeDomain,id:string){
  await row(this.pool,s,d,id);
  return (await this.pool.query('SELECT revision,status,actor,at FROM console_pg_runtime_events WHERE '+w+' AND id=$4 ORDER BY revision',[...k(s),id])).rows.map(r=>({...r,revision:Number(r.revision),at:Number(r.at)}));
 }
 async request(s:RuntimeScope,d:RuntimeDomain,actor:string,idem:unknown,raw:unknown){
  if(typeof idem!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(idem))throw new InputError('Valid idempotency key required.');
  const plan=runtimePlan(raw,s);if(runtimeDomain(plan.kind)!==d)throw new InputError('Wrong domain.');
  const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const old=(await c.query('SELECT * FROM '+t+' WHERE '+w+' AND requested_by=$4 AND idem=$5',[...k(s),actor,idem])).rows[0];
   if(old){if(old.digest!==digest||old.domain!==d)throw new InputError('Idempotency conflict.',409);return decode(old);}
   const active=Number((await c.query("SELECT count(*) AS n FROM "+t+" WHERE "+w+" AND status IN ('proposed','approved','running','unknown')",k(s))).rows[0]?.n);
   const lifecycle=['backup','restore','resize','rotate','delete'].includes(plan.kind);
   const relevant=lifecycle
    ?await c.query("SELECT * FROM "+t+" WHERE "+w+" AND domain=$4 AND status IN ('proposed','approved','running','unknown','succeeded') AND (id=$5 OR plan->'spec'->>'resourceId'=$5 OR id=$6 OR (plan->>'kind'='database' AND plan->>'name'=$7) OR (plan->>'kind'='restore' AND plan->'spec'->>'targetName'=$7))",[...k(s),d,plan.spec.resourceId,plan.spec.backupId??'',plan.spec.targetName??''])
    :await c.query("SELECT * FROM "+t+" WHERE "+w+" AND domain=$4 AND status IN ('proposed','approved','running','unknown','succeeded') AND ((plan->>'kind'=$5 AND plan->>'name'=$6) OR ($5='database' AND plan->>'kind'='restore' AND plan->'spec'->>'targetName'=$6))",[...k(s),d,plan.kind,plan.name]);
   if(plan.kind==='mobile'&&typeof plan.spec.profileId==='string')requireMobileProfile(plan,await this.mobileProfile(c,s,plan.spec.profileId));
   const existing=relevant.rows.map(decode);
   admitRuntimePlan(plan,existing,active);
   const reservations=(await c.query("SELECT * FROM "+t+" WHERE "+w+" AND status IN ('proposed','approved','running','unknown','succeeded') AND plan->>'kind' IN ('container','database','resize','restore','scheduled-job','mobile')",k(s))).rows.map(decode);
   enforceRuntimeQuota(reservations,plan);
   const result=(await c.query("INSERT INTO "+t+"(project_id,tenant_id,environment,id,domain,idem,digest,plan,status,revision,requested_by,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'proposed',1,$9,"+clock+","+clock+") RETURNING *",[...k(s),randomUUID(),d,idem,digest,JSON.stringify(plan),actor])).rows[0];
   if(!result)throw Error('Insert failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async transition(s:RuntimeScope,d:RuntimeDomain,id:string,expected:unknown,actor:string,action:'approve'|'cancel'){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);const r=await row(c,s,d,id,true),rev=Number(r.revision);
   if(!Number.isSafeInteger(expected)||expected!==rev)throw new InputError('Operation revision changed.',409);
   if(action==='approve'&&(r.status!=='proposed'||r.requested_by===actor))throw new InputError('Independent approval required.',409);
   if(action==='cancel'&&!['proposed','approved'].includes(String(r.status)))throw new InputError('Only undispatched work can be cancelled.',409);
   const result=(await c.query('UPDATE '+t+' SET status=$6,revision=revision+1,approved_by=$7,updated_at='+clock+' WHERE '+w+' AND domain=$4 AND id=$5 RETURNING *',[...k(s),d,id,action==='approve'?'approved':'cancelled',action==='approve'?actor:r.approved_by])).rows[0];
   if(!result)throw Error('Transition failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async claim(s:RuntimeScope,d:RuntimeDomain,worker:string){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const expired=(await c.query("UPDATE "+t+" SET status='unknown',revision=revision+1,outcome='lease-expired',lease_token=NULL,lease_until=NULL,updated_at="+clock+" WHERE "+w+" AND domain=$4 AND status='running' AND lease_until<="+clock+" RETURNING *",[...k(s),d])).rows;
   for(const r of expired)await event(c,s,decode(r),worker);
   const r=(await c.query("SELECT id FROM "+t+" WHERE "+w+" AND domain=$4 AND status='approved' ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",[...k(s),d])).rows[0];
   if(!r)return null;
   const token=randomUUID();
   const result=(await c.query("UPDATE "+t+" SET status='running',revision=revision+1,lease_token=$6,lease_until="+clock+"+60000,updated_at="+clock+" WHERE "+w+" AND domain=$4 AND id=$5 RETURNING *",[...k(s),d,r.id,token])).rows[0];
   if(!result)throw Error('Claim failed.');const operation=decode(result);await event(c,s,operation,worker);return {operation,token};
  });
 }
 async heartbeat(s:RuntimeScope,d:RuntimeDomain,id:string,token:string){
  return (await this.pool.query('UPDATE '+t+' SET lease_until='+clock+'+60000 WHERE '+w+" AND domain=$4 AND id=$5 AND status='running' AND lease_token=$6 AND lease_until>"+clock,[...k(s),d,id,token])).rowCount===1;
 }
 async reconcile(s:RuntimeScope,d:RuntimeDomain,id:string,expected:number,actor:string,status:'succeeded'|'failed'){
  if(!['succeeded','failed'].includes(status))throw new InputError('Invalid reconciliation outcome.');
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const r=await row(c,s,d,id,true);
   if(r.status!=='unknown'||Number(r.revision)!==expected||r.requested_by===actor)throw new InputError('Current unknown operation and independent reconciler required.',409);
   const result=(await c.query('UPDATE '+t+' SET status=$6,revision=revision+1,outcome=$7,updated_at='+clock+' WHERE '+w+' AND domain=$4 AND id=$5 RETURNING *',[...k(s),d,id,status,'reconciled-'+status])).rows[0];
   if(!result)throw Error('Reconciliation failed.');const op=decode(result);await event(c,s,op,actor);return op;
  });
 }
 async settle(s:RuntimeScope,d:RuntimeDomain,id:string,token:string,worker:string,status:'succeeded'|'failed'|'unknown'){
  return pgTransaction(this.pool,async c=>{
   await lock(c,s);
   const result=(await c.query('UPDATE '+t+' SET status=$7,revision=revision+1,outcome=$7,updated_at='+clock+",lease_token=NULL,lease_until=NULL WHERE "+w+" AND domain=$4 AND id=$5 AND status='running' AND lease_token=$6 AND lease_until>"+clock+' RETURNING *',[...k(s),d,id,token,status])).rows[0];
   if(!result)throw new InputError('Worker lease expired or fenced.',409);const op=decode(result);await event(c,s,op,worker);return op;
  });
 }
}
