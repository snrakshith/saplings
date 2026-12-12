import type {DatabaseSync} from 'node:sqlite';
import {object} from '../input.js';
import type {WebsiteAwsInput,WebsiteAwsAction} from './aws-website.js';
type State={fingerprint:string;state:string;receipt:unknown};
type Maybe<T>=T|Promise<T>;
export interface WebsiteAwsJournal{
 claim(input:WebsiteAwsInput,action:WebsiteAwsAction,fingerprint:string):Maybe<boolean>;
 get(input:WebsiteAwsInput,action:WebsiteAwsAction):Maybe<State|null>;
 settle(input:WebsiteAwsInput,action:WebsiteAwsAction,fingerprint:string,receipt:unknown|null):Maybe<boolean>;
}
export const websiteAwsJournalSchema=`
CREATE TABLE IF NOT EXISTS podium_website_aws_dispatch (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,domain TEXT NOT NULL,operation_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('certificate','certificate-validation','distribution','dns','invalidation')),
 fingerprint TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('claimed','completed','unknown')),receipt TEXT CHECK(receipt IS NULL OR json_valid(receipt)),
 PRIMARY KEY(project_id,tenant_id,environment,domain,operation_id,action),
 FOREIGN KEY(project_id,tenant_id,environment,domain) REFERENCES podium_website_domains(project_id,tenant_id,environment,domain)
) STRICT;
`;
const keys=(i:WebsiteAwsInput,a:WebsiteAwsAction)=>[i.scope.projectId,i.scope.tenantId,i.scope.environment,i.domain,i.operationId,a] as const;
const where='project_id=? AND tenant_id=? AND environment=? AND domain=? AND operation_id=? AND action=?';
export class SqliteWebsiteAwsJournal implements WebsiteAwsJournal{
 constructor(private readonly db:DatabaseSync){db.exec(websiteAwsJournalSchema);}
 claim(i:WebsiteAwsInput,a:WebsiteAwsAction,fingerprint:string){
  return this.db.prepare("INSERT INTO podium_website_aws_dispatch(project_id,tenant_id,environment,domain,operation_id,action,fingerprint,state) SELECT project_id,tenant_id,environment,domain,?,?,?,'claimed' FROM podium_website_domains WHERE project_id=? AND tenant_id=? AND environment=? AND domain=? AND status='verified' ON CONFLICT DO NOTHING").run(i.operationId,a,fingerprint,i.scope.projectId,i.scope.tenantId,i.scope.environment,i.domain).changes===1;
 }
 get(i:WebsiteAwsInput,a:WebsiteAwsAction):State|null{
  const r=this.db.prepare('SELECT fingerprint,state,receipt FROM podium_website_aws_dispatch WHERE '+where).get(...keys(i,a));
  return r?{fingerprint:String(r.fingerprint),state:String(r.state),receipt:r.receipt===null?null:JSON.parse(String(r.receipt))}:null;
 }
 settle(i:WebsiteAwsInput,a:WebsiteAwsAction,fingerprint:string,receipt:unknown|null){
  return this.db.prepare("UPDATE podium_website_aws_dispatch SET state=?,receipt=? WHERE "+where+" AND fingerprint=? AND state='claimed'").run(receipt===null?'unknown':'completed',receipt===null?null:JSON.stringify(receipt),...keys(i,a),fingerprint).changes===1;
 }
}
/** Persist only a validated minimal provider receipt, never the full AWS response. */
export function websiteAwsReceipt(action:WebsiteAwsAction,raw:unknown):unknown{
 const r=object(raw);
 if(action==='certificate'){
  if(typeof r.CertificateArn!=='string'||!/^arn:aws:acm:us-east-1:[0-9]{12}:certificate\/[a-f0-9-]{36}$/.test(r.CertificateArn))throw Error('Invalid certificate receipt.');
  return {CertificateArn:r.CertificateArn};
 }
 if(action==='dns'||action==='certificate-validation'){
  const change=object(r.ChangeInfo);
  if(typeof change.Id!=='string'||!/^\/change\/[A-Z0-9]+$/.test(change.Id))throw Error('Invalid change receipt.');
  return {ChangeInfo:{Id:change.Id}};
 }
 if(action==='distribution'){
  const d=object(r.Distribution);
  if(typeof d.Id!=='string'||! /^[A-Z0-9]{8,32}$/.test(d.Id))throw Error('Invalid distribution receipt.');
  return {Distribution:{Id:d.Id}};
 }
 if(action!=='invalidation')throw Error('Unknown website AWS action.');
 const inv=object(r.Invalidation);
 if(typeof inv.Id!=='string'||! /^[A-Z0-9]{8,32}$/.test(inv.Id)||!['InProgress','Completed'].includes(String(inv.Status)))throw Error('Invalid invalidation receipt.');
 return {Invalidation:{Id:inv.Id,Status:inv.Status}};
}
/** Claim before I/O. Never automatically reclaim a possibly dispatched write after process loss. */
export function createWebsiteAwsDispatch(journal:WebsiteAwsJournal,authorize:(input:WebsiteAwsInput)=>Promise<boolean>){
 return async(input:WebsiteAwsInput,action:WebsiteAwsAction,write:()=>Promise<unknown>,fingerprint:string)=>{
  if(input.signal.aborted||! /^[a-zA-Z0-9_-]{16,100}$/.test(input.operationId)||! /^[a-f0-9]{64}$/.test(fingerprint)||!await authorize(input))throw Error('AWS website dispatch denied.');
  if(!await journal.claim(input,action,fingerprint)){
   const r=await journal.get(input,action);
   if(r?.state==='completed'&&r.fingerprint===fingerprint)return websiteAwsReceipt(action,r.receipt);
   throw Error('AWS website dispatch uncertain or conflicting; reconcile before another write.');
  }
  let receipt:unknown;
  try{
   if(input.signal.aborted||!await authorize(input))throw Error('Authorization changed.');
   receipt=websiteAwsReceipt(action,await write());
  }catch{
   try{await journal.settle(input,action,fingerprint,null);}catch{/* committed claim remains uncertain */}
   throw Error('AWS website outcome uncertain; reconcile before another write.');
  }
  if(!await journal.settle(input,action,fingerprint,receipt))throw Error('AWS website settlement uncertain.');
  return receipt;
 };
}
