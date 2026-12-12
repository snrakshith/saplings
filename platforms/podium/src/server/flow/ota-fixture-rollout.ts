import {createHash} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {StorageAdapter} from '@saplings/sdk';
import type {RuntimeScope,RuntimeOperation,OtaRolloutView,OtaRolloutSelection} from '@saplings/types/delivery';
import type {ExpoOtaHost} from './ota-driver.js';
import {artifactNamespace} from './artifact-storage.js';
import {verifiedOtaAssets,type OtaOriginBinding,type OtaOriginRecord,type OtaOriginSource} from './ota-origin.js';
import {InputError} from '../input.js';
import {unavailableOtaRollout,type OtaRolloutPort} from './ota-rollout-port.js';

type Work=Parameters<ExpoOtaHost['publish']>[0];
type Publication=Parameters<ExpoOtaHost['publish']>[1];
const fields=['profileId','repository','platform','channel','runtimeVersion'] as const;
const key=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
const identity=(b:OtaOriginBinding)=>JSON.stringify([artifactNamespace(b.scope),...fields.map(f=>b[f])]);
const same=(a:RuntimeScope,b:RuntimeScope)=>artifactNamespace(a)===artifactNamespace(b);
const sha=(x:string|Uint8Array)=>createHash('sha256').update(x).digest('hex');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const decode=(r:Record<string,unknown>):RuntimeOperation=>({id:String(r.id),plan:JSON.parse(String(r.plan)),status:r.status as RuntimeOperation['status'],revision:Number(r.revision),requestedBy:String(r.requested_by),approvedBy:r.approved_by===null?null:String(r.approved_by),createdAt:Number(r.created_at),updatedAt:Number(r.updated_at),outcome:r.outcome===null?null:String(r.outcome)});
const selection=(r:Record<string,unknown>):OtaRolloutSelection=>({revision:Number(r.revision),operationId:String(r.operation_id),baselineId:r.baseline_id===null?null:String(r.baseline_id),percent:Number(r.percent),actor:String(r.actor),at:Number(r.at)});
/** Stable synthetic cohort. No device identifier is persisted or logged.
 * Missing/invalid identity gets the baseline, not the candidate. */
export function otaCandidateSelected(bindingKey:string,device:string|undefined,percent:number){
 if(percent===100)return true;
 if(percent<=0||!device||!/^[a-zA-Z0-9_-]{16,128}$/.test(device))return false;
 return createHash('sha256').update(JSON.stringify([bindingKey,device])).digest().readUInt32BE(0)%10000<percent*100;
}
/** Test/development only. Use the SAME SQLite connection as the runtime journal.
 * Publication is a fenced receipt, not rollout activation. A worker must settle
 * the operation successfully before an independent operator can select it. */
export function createFixtureOtaRollout(db:DatabaseSync,storage:Pick<StorageAdapter,'get'>,bindings:readonly OtaOriginBinding[],now=Date.now){
 if(!bindings.length||bindings.length>100)throw Error('Invalid fixture OTA bindings.');
 const byKey=new Map<string,OtaOriginBinding>();
 for(const binding of bindings){
  if(!['development','test'].includes(binding.scope.environment))throw Error('Fixture OTA is disabled outside development/test.');
  const k=identity(binding);if(byKey.has(k))throw Error('Duplicate fixture OTA binding.');
  byKey.set(k,structuredClone(binding));
 }
 db.exec('PRAGMA foreign_keys=ON');
 db.exec(`
 CREATE TABLE IF NOT EXISTS podium_fixture_ota_publications(
  project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL CHECK(environment IN ('development','test')),
  operation_id TEXT NOT NULL,binding_key TEXT NOT NULL,attempt_id TEXT NOT NULL,publication TEXT NOT NULL CHECK(json_valid(publication)),
  PRIMARY KEY(project_id,tenant_id,environment,operation_id),
  UNIQUE(binding_key,attempt_id),
  FOREIGN KEY(project_id,tenant_id,environment,operation_id) REFERENCES podium_runtime_operations(project_id,tenant_id,environment,id)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS podium_fixture_ota_selection(
  binding_key TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>0),operation_id TEXT NOT NULL,baseline_id TEXT,
  percent INTEGER NOT NULL CHECK(percent BETWEEN 0 AND 100),actor TEXT NOT NULL,at INTEGER NOT NULL,
  PRIMARY KEY(binding_key,revision)
 ) STRICT;
 CREATE INDEX IF NOT EXISTS podium_fixture_ota_selected ON podium_fixture_ota_selection(binding_key,operation_id,percent);
 `);
 function tx<T>(f:()=>T):T{db.exec('BEGIN IMMEDIATE');try{const result=f();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function bindingFor(scope:RuntimeScope,op:RuntimeOperation){
  if(op.plan.kind!=='mobile'||op.plan.spec.releaseKind!=='ota'||op.plan.spec.framework!=='expo')return undefined;
  return [...byKey.values()].find(b=>same(b.scope,scope)&&fields.every(f=>op.plan.spec[f]===b[f]));
 }
 function current(scope:RuntimeScope,id:string){return db.prepare("SELECT * FROM podium_runtime_operations WHERE project_id=? AND tenant_id=? AND environment=? AND domain='flow' AND id=?").get(...key(scope),id);}
 function receipt(b:OtaOriginBinding,id:string){
  const row=db.prepare('SELECT publication FROM podium_fixture_ota_publications WHERE project_id=? AND tenant_id=? AND environment=? AND operation_id=? AND binding_key=?').get(...key(b.scope),id,identity(b));
  return row?JSON.parse(String(row.publication)) as Publication:null;
 }
 function latest(b:OtaOriginBinding){const row=db.prepare('SELECT * FROM podium_fixture_ota_selection WHERE binding_key=? ORDER BY revision DESC LIMIT 1').get(identity(b));return row?selection(row):null;}
 function record(b:OtaOriginBinding,id:string,allowUnsettled=false):OtaOriginRecord|null{
  const row=current(b.scope,id),p=receipt(b,id);if(!row||!p)return null;
  const operation=decode(row);if(operation.status!=='succeeded'&&!(allowUnsettled&&['running','unknown'].includes(operation.status)))return null;
  if(bindingFor(b.scope,operation)!==b)return null;
  const result={...p,operation:{...operation,status:'succeeded' as const}};
  verifiedOtaAssets(b,result);
  return result;
 }
 const view=(b:OtaOriginBinding,id:string):OtaRolloutView=>({state:'available',mode:'fixture',published:!!receipt(b,id),selection:latest(b)});
 const port:OtaRolloutPort={
  async view(scope,operation){const b=bindingFor(scope,operation);return b&&current(scope,operation.id)?view(b,operation.id):unavailableOtaRollout();},
  async select(scope,operation,actor,revision,percent,authorize){
   const b=bindingFor(scope,operation);
   if(!b)throw new InputError('Fixture OTA binding unavailable.',503);
   if(!actor||actor===operation.requestedBy||!Number.isSafeInteger(revision)||revision<0||!Number.isSafeInteger(percent)||percent<0||percent>100||operation.status!=='succeeded')throw new InputError('Independent operator and successful release required.',409);
   let candidate:OtaOriginRecord|null;try{candidate=record(b,operation.id);}catch{throw new InputError('Verified publication required.',409);}if(!candidate)throw new InputError('Verified publication required.',409);
   for(const asset of verifiedOtaAssets(b,candidate).values()){
    const value=await storage.get(artifactNamespace(scope),asset.path);
    if(!value||value.data.byteLength>10*1024*1024||sha(value.data)!==asset.digest)throw new InputError('OTA asset evidence unavailable.',409);
   }
   await authorize();
   return tx(()=>{
    const row=current(scope,operation.id),prior=latest(b),k=identity(b);
    if(!row||row.status!=='succeeded'||Number(row.revision)!==operation.revision||String(row.requested_by)===actor||!receipt(b,operation.id)||(prior?.revision??0)!==revision)throw new InputError('OTA selection revision conflict.',409);
    if(revision>=1000)throw new InputError('Fixture selection history limit reached.',409);
    // A partial rollout cannot silently become a new baseline. Finish, pause,
    // or roll back to the retained baseline before introducing another candidate.
    if(prior&&prior.operationId!==operation.id&&prior.percent>0&&prior.percent<100&&prior.baselineId!==operation.id)throw new InputError('Resolve the current staged rollout first.',409);
    const baseline=prior?.operationId===operation.id?prior.baselineId:prior?.percent===100?prior.operationId:prior?.baselineId??null;
    const fallback=baseline===operation.id?null:baseline;
    db.prepare('INSERT INTO podium_fixture_ota_selection VALUES(?,?,?,?,?,?,?)').run(k,revision+1,operation.id,fallback,percent,actor,now());
    return view(b,operation.id);
   });
  }
 };
 const source:OtaOriginSource={
  async selected(binding,signal,device){const b=byKey.get(identity(binding));if(!b||signal.aborted||b.host!==binding.host||b.publicKey!==binding.publicKey||b.keyId!==binding.keyId)return null;
   const current=latest(b);if(!current)return null;
   const id=otaCandidateSelected(identity(b),device,current.percent)?current.operationId:current.baselineId;
   return id?record(b,id):null;
  },
  async asset(binding,path,signal){const b=byKey.get(identity(binding));if(!b||signal.aborted||b.host!==binding.host||b.publicKey!==binding.publicKey||b.keyId!==binding.keyId)return null;
   const attempt=path.split('/')[3];if(!uuid.test(attempt??''))return null;
   const row=db.prepare('SELECT operation_id FROM podium_fixture_ota_publications WHERE binding_key=? AND attempt_id=?').get(identity(b),attempt);
   if(!row)return null;
   // Only previously distributed publications remain accessible; no listing or
   // arbitrary storage read. Retention is bounded by the fixture publication cap.
   if(!db.prepare('SELECT 1 FROM podium_fixture_ota_selection WHERE binding_key=? AND operation_id=? AND percent>0 LIMIT 1').get(identity(b),String(row.operation_id)))return null;
   return record(b,String(row.operation_id));
  }
 };
 const publication:Pick<ExpoOtaHost,'publish'|'readPublished'>={
  async publish(input:Work,p:Publication){
   const b=bindingFor(input.scope,input.operation);
   if(!b||input.signal.aborted||p.attemptId!==input.fence||p.operationId!==input.operation.id)return 'rejected-before-write';
   return tx(()=>{
    const row=current(input.scope,input.operation.id);
    if(!row||row.status!=='running'||row.lease_token!==input.fence||Number(row.lease_until)<=now()||Number(row.revision)!==input.operation.revision)return 'rejected-before-write';
    const op=decode(row);if(bindingFor(input.scope,op)!==b)return 'rejected-before-write';
    try{verifiedOtaAssets(b,{...p,operation:{...op,status:'succeeded'}});}catch{return 'rejected-before-write';}
    const prior=receipt(b,op.id);
    if(prior)return JSON.stringify(prior)===JSON.stringify(p)?'submitted':'unknown';
    if(Number(db.prepare('SELECT count(*) AS n FROM podium_fixture_ota_publications WHERE binding_key=?').get(identity(b))?.n)>=100)return 'rejected-before-write';
    db.prepare('INSERT INTO podium_fixture_ota_publications VALUES(?,?,?,?,?,?,?)').run(...key(input.scope),op.id,identity(b),p.attemptId,JSON.stringify(p));
    return 'submitted';
   });
  },
  // Unknown settlement can be reconciled from an immutable receipt. Public source
  // still requires succeeded; no redispatch or activation follows observation.
  async readPublished({scope,operation,signal}){
   const b=bindingFor(scope,operation);if(!b||signal.aborted||!record(b,operation.id,true))return null;
   return receipt(b,operation.id);
  }
 };
 return {port,source,publication};
}
