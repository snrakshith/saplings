import type {DatabaseSync} from 'node:sqlite';
import type {RuntimeScope} from '../../shared/runtime-operations.js';
import {provisionerScopeKey} from '../altair/provisioner-identity.js';
import {attributeDeliveryPeriod,type ReviewedRateCard,type UsageRecord} from './cost-attribution.js';
const keys=(s:RuntimeScope)=>[s.projectId,s.tenantId,s.environment] as const;
const id=/^[a-zA-Z0-9_.:-]{1,128}$/;
type Receipt={usage:UsageRecord;source:string;evidenceDigest:string};
/** Host-verified receipts, idempotent writes and scope-bound reports. Estimates, not invoices.
 * Never accept a rate card or usage receipt directly from a browser. */
export class SqliteDeliveryUsageLedger{
 constructor(private readonly db:DatabaseSync,private readonly verify:(r:Receipt,signal:AbortSignal)=>Promise<boolean>,private readonly authorize:(s:RuntimeScope,action:'record'|'report')=>Promise<boolean>){
  db.exec(`CREATE TABLE IF NOT EXISTS podium_delivery_usage(
   project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,record_id TEXT NOT NULL,operation_id TEXT NOT NULL,
   meter TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>=0),start INTEGER NOT NULL,end INTEGER NOT NULL CHECK(end>start),
   source TEXT NOT NULL,evidence_digest TEXT NOT NULL,
   PRIMARY KEY(project_id,tenant_id,environment,record_id),
   FOREIGN KEY(project_id,tenant_id,environment,operation_id) REFERENCES podium_runtime_operations(project_id,tenant_id,environment,id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS podium_delivery_usage_period ON podium_delivery_usage(project_id,tenant_id,environment,start,end);`);
 }
 async record(receipt:Receipt,signal:AbortSignal){
  const r=structuredClone(receipt),u=r.usage,s=u.scope;provisionerScopeKey(s);
  if(!id.test(u.recordId)||!id.test(u.operationId)||!id.test(u.meter)||!id.test(r.source)||! /^[a-f0-9]{64}$/.test(r.evidenceDigest)||
   ![u.quantity,u.start,u.end].every(v=>Number.isSafeInteger(v)&&v>=0)||u.end<=u.start||signal.aborted||
   !await this.authorize(s,'record')||!await this.verify(r,signal)||signal.aborted||!await this.authorize(s,'record')||signal.aborted)throw Error('Usage receipt denied.');
  const values=[u.operationId,u.meter,u.quantity,u.start,u.end,r.source,r.evidenceDigest] as const;
  const scope=[...keys(s),u.recordId] as const;
  this.db.exec('BEGIN IMMEDIATE');
  try{
   if(!this.db.prepare('SELECT 1 FROM podium_runtime_operations WHERE project_id=? AND tenant_id=? AND environment=? AND id=?').get(...keys(s),u.operationId))throw Error('Usage operation not found.');
   const old=this.db.prepare('SELECT operation_id,meter,quantity,start,end,source,evidence_digest FROM podium_delivery_usage WHERE project_id=? AND tenant_id=? AND environment=? AND record_id=?').get(...scope);
   if(old&&JSON.stringify(Object.values(old))!==JSON.stringify(values))throw Error('Usage receipt identity conflict.');
   if(!old)this.db.prepare('INSERT INTO podium_delivery_usage(project_id,tenant_id,environment,record_id,operation_id,meter,quantity,start,end,source,evidence_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...scope,...values);
   this.db.exec('COMMIT');return old?'replayed':'recorded';
  }catch(e){this.db.exec('ROLLBACK');throw e;}
 }
 async report(scope:RuntimeScope,card:ReviewedRateCard,period:{start:number;end:number}){
  const s=structuredClone(scope),c=structuredClone(card),p=structuredClone(period);provisionerScopeKey(s);
  if(!Number.isSafeInteger(p.start)||!Number.isSafeInteger(p.end)||p.start<0||p.end<=p.start||!await this.authorize(s,'report'))throw Error('Usage report denied.');
  const rows=this.db.prepare('SELECT record_id,operation_id,meter,quantity,start,end FROM podium_delivery_usage WHERE project_id=? AND tenant_id=? AND environment=? AND start<? AND end>? ORDER BY record_id LIMIT 10001').all(...keys(s),p.end,p.start);
  if(rows.length>10000)throw Error('Usage period exceeds bounded reporting limit.');
  const usage=rows.map(r=>({scope:s,recordId:String(r.record_id),operationId:String(r.operation_id),meter:String(r.meter),quantity:Number(r.quantity),start:Number(r.start),end:Number(r.end)}));
  return {...attributeDeliveryPeriod(s,usage,c,p),coverage:'recorded-receipts-only' as const};
 }
}
