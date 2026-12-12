import { randomUUID, createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {deliveryOutboxSchema} from './outbox.js';
import { InputError } from '../input.js';
import { admitRuntimePlan } from './runtime-admission.js';
import {enforceRuntimeQuota} from './runtime-quota.js';
import { runtimePlan } from './runtime-plans.js';
import {inventoryQuery,inventoryPage} from './runtime-inventory.js';
import {outboxSummary} from './outbox-summary.js';
import {activityWindow,dailyActivity} from './runtime-activity.js';
import {runtimeDashboard} from './runtime-dashboard.js';
import {sqliteAltairServiceSchema,altairServiceInput,decodeAltairService,sameAltairService} from '../altair/service-profile.js';
import {sqliteMobileProfileSchema,mobileProfileInput,decodeMobileProfile,sameMobileProfile,requireMobileProfile} from '../flow/mobile-project-profile.js';
import { runtimeDomain, type RuntimeInventoryQuery, type RuntimeScope, type RuntimePlan, type RuntimeOperation, type RuntimeDomain, type RuntimeStatus } from '../../shared/runtime-operations.js';

export const runtimeSchema = deliveryOutboxSchema+sqliteMobileProfileSchema+sqliteAltairServiceSchema+`
CREATE TABLE IF NOT EXISTS podium_runtime_operations (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id TEXT NOT NULL, domain TEXT NOT NULL CHECK(domain IN ('flow','altair')), idem TEXT NOT NULL, digest TEXT NOT NULL,
 plan TEXT NOT NULL CHECK(json_valid(plan)), status TEXT NOT NULL CHECK(status IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')),
 revision INTEGER NOT NULL CHECK(revision>0), requested_by TEXT NOT NULL, approved_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, outcome TEXT, lease_token TEXT, lease_until INTEGER,
 PRIMARY KEY(project_id,tenant_id,environment,id), UNIQUE(project_id,tenant_id,environment,requested_by,idem),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS podium_runtime_queue ON podium_runtime_operations(status,created_at,id);
CREATE TRIGGER IF NOT EXISTS podium_runtime_altair_service_scope BEFORE INSERT ON podium_runtime_operations
WHEN json_extract(NEW.plan,'$.spec.serviceId') IS NOT NULL AND (NEW.domain<>'altair' OR json_extract(NEW.plan,'$.kind') NOT IN ('database','scheduled-job') OR NOT EXISTS(SELECT 1 FROM podium_altair_services s WHERE s.project_id=NEW.project_id AND s.tenant_id=NEW.tenant_id AND s.environment=NEW.environment AND s.id=json_extract(NEW.plan,'$.spec.serviceId')))
BEGIN SELECT RAISE(ABORT,'Scoped Altair service required'); END;
CREATE TRIGGER IF NOT EXISTS podium_altair_service_reference_delete BEFORE DELETE ON podium_altair_services
WHEN EXISTS(SELECT 1 FROM podium_runtime_operations o WHERE o.project_id=OLD.project_id AND o.tenant_id=OLD.tenant_id AND o.environment=OLD.environment AND json_extract(o.plan,'$.spec.serviceId')=OLD.id)
BEGIN SELECT RAISE(ABORT,'Altair service is referenced'); END;
CREATE INDEX IF NOT EXISTS podium_runtime_inventory_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,created_at DESC,id DESC);
CREATE TRIGGER IF NOT EXISTS podium_runtime_integrity_insert BEFORE INSERT ON podium_runtime_operations
WHEN COALESCE((NEW.domain='flow' AND json_extract(NEW.plan,'$.kind') IN ('mobile','container')) OR
 (NEW.domain='altair' AND json_extract(NEW.plan,'$.kind') IN ('database','scheduled-job','backup','restore','resize','rotate','delete')),0)=0
 OR NOT ((NEW.status='running' AND NEW.lease_token IS NOT NULL AND NEW.lease_token<>'' AND NEW.lease_until IS NOT NULL)
 OR (NEW.status<>'running' AND NEW.lease_token IS NULL AND NEW.lease_until IS NULL))
 OR (NEW.approved_by IS NOT NULL AND NEW.approved_by=NEW.requested_by)
BEGIN SELECT RAISE(ABORT,'Invalid runtime journal invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_integrity_update BEFORE UPDATE ON podium_runtime_operations
WHEN COALESCE((NEW.domain='flow' AND json_extract(NEW.plan,'$.kind') IN ('mobile','container')) OR
 (NEW.domain='altair' AND json_extract(NEW.plan,'$.kind') IN ('database','scheduled-job','backup','restore','resize','rotate','delete')),0)=0
 OR NOT ((NEW.status='running' AND NEW.lease_token IS NOT NULL AND NEW.lease_token<>'' AND NEW.lease_until IS NOT NULL)
 OR (NEW.status<>'running' AND NEW.lease_token IS NULL AND NEW.lease_until IS NULL))
 OR (NEW.approved_by IS NOT NULL AND NEW.approved_by=NEW.requested_by)
BEGIN SELECT RAISE(ABORT,'Invalid runtime journal invariant'); END;
CREATE TABLE IF NOT EXISTS podium_runtime_events (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,id TEXT NOT NULL,
 revision INTEGER NOT NULL,status TEXT NOT NULL,actor TEXT NOT NULL,at INTEGER NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id,revision),
 FOREIGN KEY(project_id,tenant_id,environment,id) REFERENCES podium_runtime_operations(project_id,tenant_id,environment,id)
) STRICT;
CREATE INDEX IF NOT EXISTS podium_runtime_events_scope_activity ON podium_runtime_events(project_id,tenant_id,environment,at DESC,id DESC,revision DESC);
CREATE TRIGGER IF NOT EXISTS podium_runtime_event_integrity_insert BEFORE INSERT ON podium_runtime_events
WHEN NEW.revision<=0 OR NEW.status NOT IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')
BEGIN SELECT RAISE(ABORT,'Invalid runtime event invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_event_integrity_update BEFORE UPDATE ON podium_runtime_events
WHEN NEW.revision<=0 OR NEW.status NOT IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')
BEGIN SELECT RAISE(ABORT,'Invalid runtime event invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_outbox AFTER INSERT ON podium_runtime_events
BEGIN
 INSERT INTO podium_delivery_outbox(project_id,tenant_id,environment,event_key,kind,resource_id,status,revision,at)
 VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,'runtime:'||NEW.id||':'||NEW.revision,'runtime',NEW.id,NEW.status,NEW.revision,NEW.at);
END;
CREATE INDEX IF NOT EXISTS podium_runtime_name_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.kind'),json_extract(plan,'$.name'),status);
CREATE INDEX IF NOT EXISTS podium_runtime_resource_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.spec.resourceId'),status);
CREATE INDEX IF NOT EXISTS podium_runtime_restore_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.spec.targetName'),status);
CREATE TRIGGER IF NOT EXISTS podium_runtime_lifecycle_scope BEFORE INSERT ON podium_runtime_operations
WHEN json_extract(NEW.plan,'$.kind') IN ('backup','restore','resize','rotate','delete')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM podium_runtime_operations r WHERE r.project_id=NEW.project_id AND r.tenant_id=NEW.tenant_id AND r.environment=NEW.environment AND r.domain='altair' AND r.id=json_extract(NEW.plan,'$.spec.resourceId') AND json_extract(r.plan,'$.kind')='database' AND r.status='succeeded') THEN RAISE(ABORT,'Scoped verified database required') END;
 SELECT CASE WHEN json_extract(NEW.plan,'$.kind')='restore' AND NOT EXISTS(SELECT 1 FROM podium_runtime_operations b WHERE b.project_id=NEW.project_id AND b.tenant_id=NEW.tenant_id AND b.environment=NEW.environment AND b.domain='altair' AND b.id=json_extract(NEW.plan,'$.spec.backupId') AND json_extract(b.plan,'$.kind')='backup' AND b.status='succeeded' AND json_extract(b.plan,'$.spec.resourceId')=json_extract(NEW.plan,'$.spec.resourceId')) THEN RAISE(ABORT,'Scoped verified backup required') END;
END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_immutable_plan BEFORE UPDATE OF project_id,tenant_id,environment,id,domain,plan,digest ON podium_runtime_operations
WHEN OLD.project_id<>NEW.project_id OR OLD.tenant_id<>NEW.tenant_id OR OLD.environment<>NEW.environment OR OLD.id<>NEW.id OR OLD.domain<>NEW.domain OR OLD.plan<>NEW.plan OR OLD.digest<>NEW.digest
BEGIN SELECT RAISE(ABORT,'Runtime operation identity and plan are immutable'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_lifecycle_reference_delete BEFORE DELETE ON podium_runtime_operations
WHEN EXISTS(SELECT 1 FROM podium_runtime_operations r WHERE r.project_id=OLD.project_id AND r.tenant_id=OLD.tenant_id AND r.environment=OLD.environment AND (json_extract(r.plan,'$.spec.resourceId')=OLD.id OR json_extract(r.plan,'$.spec.backupId')=OLD.id))
BEGIN SELECT RAISE(ABORT,'Runtime operation is referenced'); END;

`;
const where='project_id=? AND tenant_id=? AND environment=?';
const keys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
const decode=(r:Record<string,unknown>):RuntimeOperation=>({id:String(r.id),plan:JSON.parse(String(r.plan)) as RuntimePlan,status:r.status as RuntimeStatus,revision:Number(r.revision),requestedBy:String(r.requested_by),approvedBy:r.approved_by===null?null:String(r.approved_by),createdAt:Number(r.created_at),updatedAt:Number(r.updated_at),outcome:r.outcome===null?null:String(r.outcome)});
export class RuntimeOperationStore {
 constructor(private readonly db:DatabaseSync,private readonly now=Date.now){db.exec('PRAGMA foreign_keys=ON');db.exec(runtimeSchema);}
 private tx<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 private row(scope:RuntimeScope,id:string,domain:RuntimeDomain){
  const r=this.db.prepare('SELECT * FROM podium_runtime_operations WHERE '+where+' AND id=? AND domain=?').get(...keys(scope),id,domain);
  if(!r)throw new InputError('Operation not found.',404);return r;
 }
 private event(scope:RuntimeScope,id:string,revision:number,status:RuntimeStatus,actor:string){
  this.db.prepare('INSERT INTO podium_runtime_events VALUES(?,?,?,?,?,?,?,?)').run(...keys(scope),id,revision,status,actor,this.now());
 }
 get(scope:RuntimeScope,domain:RuntimeDomain,id:string){return decode(this.row(scope,id,domain));}
 list(scope:RuntimeScope,domain:RuntimeDomain){return this.db.prepare('SELECT * FROM podium_runtime_operations WHERE '+where+' AND domain=? ORDER BY created_at DESC,id DESC LIMIT 100').all(...keys(scope),domain).map(decode);}
 page(scope:RuntimeScope,domain:RuntimeDomain,query:RuntimeInventoryQuery){
  const q=inventoryQuery(domain,query),args:(string|number)[]=[...keys(scope),domain];
  let sql='SELECT * FROM podium_runtime_operations WHERE '+where+' AND domain=?';
  if(q.kind){sql+=" AND json_extract(plan,'$.kind')=?";args.push(q.kind);}
  if(q.status){sql+=' AND status=?';args.push(q.status);}
  if(q.resourceId){sql+=" AND json_extract(plan,'$.spec.resourceId')=?";args.push(q.resourceId);}
  if(q.before){sql+=' AND (created_at < ? OR (created_at = ? AND id < ?))';args.push(q.before.at,q.before.at,q.before.id);}
  return inventoryPage(this.db.prepare(sql+' ORDER BY created_at DESC,id DESC LIMIT 101').all(...args).map(decode));
 }
 summary(scope:RuntimeScope,domain:RuntimeDomain){
  const rows=this.db.prepare('SELECT status,count(*) AS count FROM podium_runtime_operations WHERE '+where+' AND domain=? GROUP BY status').all(...keys(scope),domain);
  const counts:Record<RuntimeStatus,number>={proposed:0,approved:0,cancelled:0,running:0,succeeded:0,failed:0,unknown:0};
  for(const row of rows)if(Object.hasOwn(counts,String(row.status)))counts[row.status as RuntimeStatus]=Number(row.count);
  return counts;
 }
 private mobileProfile(scope:RuntimeScope,id:string){
  const row=this.db.prepare('SELECT profile,created_at,created_by FROM podium_mobile_profiles WHERE '+where+' AND id=?').get(...keys(scope),id);
  return row?decodeMobileProfile(row):null;
 }
 private altairService(scope:RuntimeScope,id:string){const row=this.db.prepare('SELECT profile,created_at,created_by FROM podium_altair_services WHERE '+where+' AND id=?').get(...keys(scope),id);return row?decodeAltairService(row):null;}
 altairServices(scope:RuntimeScope){return this.db.prepare('SELECT profile,created_at,created_by FROM podium_altair_services WHERE '+where+' ORDER BY id LIMIT 100').all(...keys(scope)).map(decodeAltairService);}
 createAltairService(scope:RuntimeScope,actor:string,raw:unknown){
  const profile=altairServiceInput(raw);
  return this.tx(()=>{
   const existing=this.altairService(scope,profile.id);
   if(existing){if(!sameAltairService(existing,profile))throw new InputError('Altair service identity already exists.',409);return existing;}
   if(Number(this.db.prepare('SELECT count(*) AS n FROM podium_altair_services WHERE '+where).get(...keys(scope))?.n)>=100)throw new InputError('Altair service limit exceeded.',409);
   const createdAt=this.now();
   this.db.prepare('INSERT INTO podium_altair_services(project_id,tenant_id,environment,id,profile,created_at,created_by) VALUES(?,?,?,?,?,?,?)').run(...keys(scope),profile.id,JSON.stringify(profile),createdAt,actor);
   return {...profile,createdAt,createdBy:actor};
  });
 }
 mobileProfiles(scope:RuntimeScope){return this.db.prepare('SELECT profile,created_at,created_by FROM podium_mobile_profiles WHERE '+where+' ORDER BY id LIMIT 100').all(...keys(scope)).map(decodeMobileProfile);}
 createMobileProfile(scope:RuntimeScope,actor:string,raw:unknown){
  const profile=mobileProfileInput(raw);
  return this.tx(()=>{
   const existing=this.mobileProfile(scope,profile.id);
   if(existing){if(!sameMobileProfile(existing,profile))throw new InputError('Mobile profile identity already exists.',409);return existing;}
   if(Number(this.db.prepare('SELECT count(*) AS n FROM podium_mobile_profiles WHERE '+where).get(...keys(scope))?.n)>=100)throw new InputError('Mobile profile limit exceeded.',409);
   const createdAt=this.now();
   this.db.prepare('INSERT INTO podium_mobile_profiles(project_id,tenant_id,environment,id,profile,created_at,created_by) VALUES(?,?,?,?,?,?,?)').run(...keys(scope),profile.id,JSON.stringify(profile),createdAt,actor);
   return {...profile,createdAt,createdBy:actor};
  });
 }
 dashboard(scope:RuntimeScope,domain:RuntimeDomain){
  return this.tx(()=>{
   const counts=this.db.prepare("SELECT json_extract(plan,'$.kind') AS kind,status,count(*) AS count FROM podium_runtime_operations WHERE "+where+" AND domain=? GROUP BY kind,status ORDER BY kind,status").all(...keys(scope),domain);
   const activity=this.db.prepare("SELECT e.id,e.revision,e.status,e.actor,e.at,json_extract(o.plan,'$.kind') AS kind,json_extract(o.plan,'$.name') AS name FROM podium_runtime_events e JOIN podium_runtime_operations o ON o.project_id=e.project_id AND o.tenant_id=e.tenant_id AND o.environment=e.environment AND o.id=e.id WHERE e.project_id=? AND e.tenant_id=? AND e.environment=? AND o.domain=? ORDER BY e.at DESC,e.id DESC,e.revision DESC LIMIT 100").all(...keys(scope),domain);
   const window=activityWindow(this.now());
   const trend=this.db.prepare("SELECT CAST(e.at / 86400000 AS INTEGER) AS day,e.status,count(*) AS count FROM podium_runtime_events e JOIN podium_runtime_operations o ON o.project_id=e.project_id AND o.tenant_id=e.tenant_id AND o.environment=e.environment AND o.id=e.id WHERE e.project_id=? AND e.tenant_id=? AND e.environment=? AND o.domain=? AND e.at>=? AND e.at<=? AND e.status IN ('proposed','succeeded','failed','unknown','cancelled') GROUP BY day,e.status ORDER BY day,e.status").all(...keys(scope),domain,window.start,window.end);
   const relay=this.db.prepare("SELECT state,count(*) AS count FROM podium_delivery_outbox WHERE "+where+" GROUP BY state").all(...keys(scope));
   return {...runtimeDashboard(domain,counts,activity),dailyActivity:dailyActivity(window,trend),outbox:outboxSummary(relay)};
  });
 }
 history(scope:RuntimeScope,domain:RuntimeDomain,id:string){this.row(scope,id,domain);return this.db.prepare('SELECT revision,status,actor,at FROM podium_runtime_events WHERE '+where+' AND id=? ORDER BY revision').all(...keys(scope),id);}
 request(scope:RuntimeScope,domain:RuntimeDomain,actor:string,idem:unknown,raw:unknown){
  if(typeof idem!=='string'||!/^[a-zA-Z0-9_-]{16,100}$/.test(idem))throw new InputError('Valid idempotency key required.');
  const plan=runtimePlan(raw,scope);
  if(runtimeDomain(plan.kind)!==domain)throw new InputError('Operation does not belong to this domain.');
  const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  return this.tx(()=>{
   const old=this.db.prepare('SELECT * FROM podium_runtime_operations WHERE '+where+' AND requested_by=? AND idem=?').get(...keys(scope),actor,idem);
   if(old){if(old.digest!==digest||old.domain!==domain)throw new InputError('Idempotency conflict.',409);return decode(old);}
   const active=Number(this.db.prepare("SELECT count(*) AS n FROM podium_runtime_operations WHERE "+where+" AND status IN ('proposed','approved','running','unknown')").get(...keys(scope))?.n);
   if(active>=50)throw new InputError('Active operation quota exceeded.',409);
   const lifecycle=['backup','restore','resize','rotate','delete'].includes(plan.kind);
   const relevant=lifecycle
    ?this.db.prepare("SELECT * FROM podium_runtime_operations WHERE "+where+" AND domain=? AND status IN ('proposed','approved','running','unknown','succeeded') AND (id=? OR json_extract(plan,'$.spec.resourceId')=? OR id=? OR (json_extract(plan,'$.kind')='database' AND json_extract(plan,'$.name')=?) OR (json_extract(plan,'$.kind')='restore' AND json_extract(plan,'$.spec.targetName')=?))").all(...keys(scope),domain,String(plan.spec.resourceId),String(plan.spec.resourceId),String(plan.spec.backupId??''),String(plan.spec.targetName??''),String(plan.spec.targetName??''))
    :this.db.prepare("SELECT * FROM podium_runtime_operations WHERE "+where+" AND domain=? AND status IN ('proposed','approved','running','unknown','succeeded') AND ((json_extract(plan,'$.kind')=? AND json_extract(plan,'$.name')=?) OR (?='database' AND json_extract(plan,'$.kind')='restore' AND json_extract(plan,'$.spec.targetName')=?))").all(...keys(scope),domain,plan.kind,plan.name,plan.kind,plan.name);
   if(plan.kind==='mobile'&&typeof plan.spec.profileId==='string')requireMobileProfile(plan,this.mobileProfile(scope,plan.spec.profileId));
   if(typeof plan.spec.serviceId==='string'&&!this.altairService(scope,plan.spec.serviceId))throw new InputError('Scoped Altair service required.',409);
   const existing=relevant.map(decode);
   admitRuntimePlan(plan,existing,active);
   const reservations=this.db.prepare("SELECT * FROM podium_runtime_operations WHERE "+where+" AND status IN ('proposed','approved','running','unknown','succeeded') AND json_extract(plan,'$.kind') IN ('container','database','resize','restore','scheduled-job','mobile')").all(...keys(scope)).map(decode);
   enforceRuntimeQuota(reservations,plan);
   const id=randomUUID(),now=this.now();
   this.db.prepare('INSERT INTO podium_runtime_operations(project_id,tenant_id,environment,id,domain,idem,digest,plan,status,revision,requested_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(...keys(scope),id,domain,idem,digest,JSON.stringify(plan),'proposed',1,actor,now,now);
   this.event(scope,id,1,'proposed',actor);return decode(this.row(scope,id,domain));
  });
 }
 transition(scope:RuntimeScope,domain:RuntimeDomain,id:string,expected:unknown,actor:string,action:'approve'|'cancel'){
  return this.tx(()=>{
   const row=this.row(scope,id,domain),rev=Number(row.revision);
   if(!Number.isSafeInteger(expected)||expected!==rev)throw new InputError('Operation revision changed.',409);
   if(action==='approve'&&(row.status!=='proposed'||row.requested_by===actor))throw new InputError('Independent approval required.',409);
   if(action==='cancel'&&!['proposed','approved'].includes(String(row.status)))throw new InputError('Only undispatched work can be cancelled.',409);
   const status=action==='approve'?'approved':'cancelled';
   this.db.prepare('UPDATE podium_runtime_operations SET status=?,revision=?,approved_by=?,updated_at=? WHERE '+where+' AND id=?').run(status,rev+1,action==='approve'?actor:row.approved_by as string|null,this.now(),...keys(scope),id);
   this.event(scope,id,rev+1,status,actor);return decode(this.row(scope,id,domain));
  });
 }
 /** Only trusted host workers may claim; never exposed by HTTP. A lost lease is uncertain, not retried. */
 claim(scope:RuntimeScope,domain:RuntimeDomain,worker:string){
  return this.tx(()=>{
   const running=this.db.prepare("SELECT * FROM podium_runtime_operations WHERE "+where+" AND domain=? AND status='running' AND lease_until<=?").all(...keys(scope),domain,this.now());
   for(const r of running){
    const id=String(r.id),rev=Number(r.revision)+1;
    this.db.prepare("UPDATE podium_runtime_operations SET status='unknown',revision=?,outcome='lease-expired',lease_token=NULL,lease_until=NULL,updated_at=? WHERE "+where+' AND id=?').run(rev,this.now(),...keys(scope),id);
    this.event(scope,id,rev,'unknown',worker);
   }
   const r=this.db.prepare("SELECT * FROM podium_runtime_operations WHERE "+where+" AND domain=? AND status='approved' ORDER BY created_at,id LIMIT 1").get(...keys(scope),domain);
   if(!r)return null;
   const token=randomUUID(),id=String(r.id),rev=Number(r.revision)+1;
   this.db.prepare("UPDATE podium_runtime_operations SET status='running',revision=?,lease_token=?,lease_until=?,updated_at=? WHERE "+where+' AND id=?').run(rev,token,this.now()+60000,this.now(),...keys(scope),id);
   this.event(scope,id,rev,'running',worker);return {operation:decode(this.row(scope,id,domain)),token};
  });
 }
 heartbeat(scope:RuntimeScope,domain:RuntimeDomain,id:string,token:string){
  const now=this.now();return this.db.prepare("UPDATE podium_runtime_operations SET lease_until=? WHERE "+where+" AND domain=? AND id=? AND status='running' AND lease_token=? AND lease_until>?").run(now+60000,...keys(scope),domain,id,token,now).changes===1;
 }
 /** Trusted host reconciliation only: read-only provider evidence is required by caller. */
 reconcile(scope:RuntimeScope,domain:RuntimeDomain,id:string,expected:number,actor:string,status:'succeeded'|'failed'){
  return this.tx(()=>{
   const r=this.row(scope,id,domain);
   if(r.status!=='unknown'||Number(r.revision)!==expected||!['succeeded','failed'].includes(status)||r.requested_by===actor)throw new InputError('Current unknown operation and independent reconciler required.',409);
   this.db.prepare('UPDATE podium_runtime_operations SET status=?,revision=?,outcome=?,updated_at=? WHERE '+where+' AND id=?').run(status,expected+1,'reconciled-'+status,this.now(),...keys(scope),id);
   this.event(scope,id,expected+1,status,actor);return decode(this.row(scope,id,domain));
  });
 }
 /** No retries after uncertain provider side effects. A qualified provider must independently verify success. */
 settle(scope:RuntimeScope,domain:RuntimeDomain,id:string,token:string,worker:string,status:'succeeded'|'failed'|'unknown'){
  return this.tx(()=>{
   const r=this.row(scope,id,domain),rev=Number(r.revision)+1;
   const changed=this.db.prepare("UPDATE podium_runtime_operations SET status=?,revision=?,outcome=?,updated_at=?,lease_token=NULL,lease_until=NULL WHERE "+where+" AND id=? AND status='running' AND lease_token=? AND lease_until>?").run(status,rev,status,this.now(),...keys(scope),id,token,this.now()).changes;
   if(!changed)throw new InputError('Worker lease expired or fenced.',409);
   this.event(scope,id,rev,status,worker);return decode(this.row(scope,id,domain));
  });
 }
}
