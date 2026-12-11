import { Router } from 'express';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { and, eq, desc, ilike, sql, gte, lt } from 'drizzle-orm';
import { z } from 'zod';
import {lockOrganization,guardDomainMutation} from './domain-guards.js';
import {domainContract,validateDomainData,domainStoredData,initialState,allowedState,isApprovalResource} from './domain-contracts.js';
import {verifyExternalReferences} from './foundation-external-references.js';
import {previewImport} from '@saplings/sdk/data-exchange';
import {reportingWindow} from '@saplings/sdk/reporting';
import * as legacy from './schema.js';
import * as tables from './business-schema.js';
import { registry, legacyFields, canResource, ownedResources, canAccessAllRecords, employeePublicFields, can, businessInput, businessPatch, extractReferences, type Actor } from './foundation-policy.js';
import { appendEvent } from './foundation-events.js';
const isLegacy=(resource:string)=>Object.hasOwn(legacyFields,resource);
function tableFor(resource:string):any {
  if(!Object.hasOwn(registry,resource))return undefined;
  const source = isLegacy(resource) ? legacy : tables;
  return (source as Record<string,unknown>)[resource];
}
const nameKeys=['name','title','subject'];
export function toRecord(resource:string,row:any,actor?:Actor){
  if(!isLegacy(resource))return row;
  const meta=row.metadata??{};
  const data=Object.fromEntries((legacyFields[resource]??[]).filter(k=>row[k]!==null&&row[k]!==undefined).map(k=>[k,row[k]]));
  const merged=domainContract(resource)?{...data,...(meta.data??{})}:{...(meta.data??{}),...data};
  const visible=resource==='employees'&&actor&&!can(actor,'hrms-private','read')?employeePublicFields(merged):merged;
  return {id:row.id,organizationId:row.organizationId,recordOwnerId:row.recordOwnerId,name:row.name??row.title??row.subject??meta.displayName??row.id,status:row.status??row.stage??meta.lifecycleStatus??'draft',data:visible,createdAt:row.createdAt};
}
export function legacyValues(resource:string,input:z.infer<typeof businessPatch>,old?:any){
  const fields=legacyFields[resource]??[];
  const values:Record<string,unknown>={};
  const data={...(old?.metadata?.data??{}),...(input.data??{})};
  for(const k of fields)if(Object.hasOwn(input.data??{},k)){
    const raw=input.data![k];const v=typeof raw==='number'?String(raw):raw;if(typeof v!=='string'||v.length>4096)throw Error('invalid field');
    values[k]=v;
  }
  const nameKey=nameKeys.find(k=>fields.includes(k));
  if(nameKey&&input.name!==undefined)values[nameKey]=input.name;
  const statusKey=fields.includes('status')?'status':fields.includes('stage')?'stage':undefined;
  if(statusKey&&input.status!==undefined)values[statusKey]=input.status;
  values.metadata={...(old?.metadata??{}),data,displayName:input.name??old?.metadata?.displayName,lifecycleStatus:input.status??old?.metadata?.lifecycleStatus};
  return values;
}
export function recordWhere(actor:Actor,resource:string,table:any,action:'read'|'write'){
  return and(eq(table.organizationId,actor.org),ownedResources.has(resource)&&!canAccessAllRecords(actor,resource,action)?eq(table.recordOwnerId,actor.sub):undefined);
}
export function validateEmployeeWrite(actor:Actor,resource:string,data:Record<string,unknown>){
 if(resource==='employees'&&!can(actor,'hrms-private','write')&&Object.keys(data).some(k=>!Object.hasOwn(employeePublicFields(data),k)))throw Error('private employee fields require permission');
}
export function legacyResponse(actor:Actor,resource:string,row:any){
 if(resource!=='employees'||can(actor,'hrms-private','read'))return row;
 const {id,organizationId,createdAt}=row;
 return {id,organizationId,createdAt,...employeePublicFields(row)};
}
export async function verifyReferences(tx:any,actor:Actor,resource:string,data:Record<string,unknown>,authorization?:string){
  if(!previewImport([data],row=>row,1).canCommit)throw Error('Invalid business data');
  await verifyExternalReferences(data,actor.org,authorization);
  for(const ref of extractReferences(resource,data)){
    if(!canResource(actor,ref.resource,'read'))throw Error('reference permission required');
    const table=tableFor(ref.resource);
    const rows=await tx.select({id:table.id}).from(table).where(and(eq(table.id,ref.id),recordWhere(actor,ref.resource,table,'read'))).limit(1);
    if(!rows.length)throw Error('invalid reference');
  }
}
export function createBusinessRouter(pool:Pool){
  const db=drizzle(pool);const router=Router();
  router.get('/catalog',(_req,res)=>{
    const actor=res.locals.actor as Actor;
    res.json(Object.fromEntries(Object.entries(registry).filter(([r])=>canResource(actor,r,'read'))));
  });
  // Bounded, authorization-filtered search, reporting and export. No private
  // metadata is indexed, and the same record scope is used as ordinary reads.
  router.get('/:resource/search',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'read'))return res.status(403).json({error:'forbidden'});
    const query=z.string().trim().min(1).max(120).safeParse(req.query.q);
    if(!query.success)return res.status(400).json({error:'invalid_query'});
    try{
      const field=table.name??table.title??table.subject??sql`coalesce(${table.metadata}->>'displayName','')`;
      const rows=await db.select().from(table).where(and(recordWhere(actor,resource,table,'read'),ilike(field,'%'+query.data+'%'))).orderBy(desc(table.createdAt),desc(table.id)).limit(100);
      res.json(rows.map(row=>toRecord(resource,row,actor)));
    }catch{res.status(500).json({error:'internal_error'});}
  });
  router.get('/:resource/report',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'read'))return res.status(403).json({error:'forbidden'});
    try{
      const start=z.coerce.number().int().nonnegative().parse(req.query.start),end=z.coerce.number().int().positive().parse(req.query.end);
      const window=reportingWindow(start,end);
      const status=table.status??table.stage??sql`coalesce(${table.metadata}->>'lifecycleStatus','draft')`;
      const rows=await db.select({status,count:sql<number>`count(*)::integer`}).from(table).where(and(recordWhere(actor,resource,table,'read'),gte(table.createdAt,new Date(window.start)),lt(table.createdAt,new Date(window.end)))).groupBy(status);
      res.json({start,end,rows});
    }catch{res.status(400).json({error:'invalid_report'});}
  });
  router.get('/:resource/export',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'read')||!can(actor,'export','read'))return res.status(403).json({error:'forbidden'});
    try{
      const rows=await db.select().from(table).where(recordWhere(actor,resource,table,'read')).orderBy(desc(table.createdAt),desc(table.id)).limit(1001);
      if(rows.length>1000)return res.status(409).json({error:'export_limit_exceeded'});
      res.set('Cache-Control','no-store').attachment(resource+'.json').json(rows.map(row=>toRecord(resource,row,actor)));
    }catch{res.status(500).json({error:'internal_error'});}
  });
  router.patch('/:resource/:id/owner',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table||!ownedResources.has(resource))return res.status(404).json({error:'unknown_resource'});
    if(actor.role!=='admin'||!canResource(actor,resource,'write'))return res.status(403).json({error:'forbidden'});
    try{
      const id=z.string().uuid().parse(req.params.id),owner=z.object({ownerId:z.string().uuid()}).strict().parse(req.body).ownerId;
      const row=await db.transaction(async tx=>{
        const members=await tx.select({id:legacy.users.id}).from(legacy.users).where(and(eq(legacy.users.id,owner),eq(legacy.users.organizationId,actor.org),eq(legacy.users.disabled,false))).limit(1);
        if(!members.length)throw Error('invalid owner');
        const [updated]=await tx.update(table).set({recordOwnerId:owner}).where(and(eq(table.id,id),eq(table.organizationId,actor.org))).returning() as any[];
        if(updated)await appendEvent(tx,actor,resource,id,'update');
        return updated;
      });
      if(!row)return res.status(404).json({error:'not_found'});
      res.json(toRecord(resource,row,actor));
    }catch{res.status(400).json({error:'invalid_owner'});}
  });
  router.get('/:resource',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'read'))return res.status(403).json({error:'forbidden'});
    try{const rows=await db.select().from(table).where(recordWhere(actor,resource,table,'read')).orderBy(desc(table.createdAt),desc(table.id)).limit(100);
      res.json(rows.map(row=>toRecord(resource,row,actor)));
    }catch{res.status(500).json({error:'internal_error'});}
  });
  router.post('/:resource',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'write'))return res.status(403).json({error:'forbidden'});
    try{
      const input=businessInput.parse(req.body);
      if(domainContract(resource)){input.data=validateDomainData(resource,input.data??{});input.status=initialState(resource);}
      const record=await db.transaction(async tx=>{
        if(domainContract(resource)){await lockOrganization(tx,actor.org);await guardDomainMutation(tx,actor.org,resource,null,input.data??{},input.status??'draft');}
        validateEmployeeWrite(actor,resource,input.data??{});
        await verifyReferences(tx,actor,resource,input.data??{},req.get('authorization'));
        const values:Record<string,unknown>=isLegacy(resource)?legacyValues(resource,input):input;
        if(resource==='campaigns')values.metadata={...(values.metadata as Record<string,unknown>),provider:'mock',liveSpend:false};
        const [row]=await tx.insert(table).values({...values,organizationId:actor.org,...(ownedResources.has(resource)?{recordOwnerId:actor.sub}:{})}).returning() as any[];
        await appendEvent(tx,actor,resource,row.id,'create');return row;
      });
      res.status(201).json(toRecord(resource,record,actor));
    }catch{res.status(400).json({error:'invalid_request'});}
  });
  router.patch('/:resource/:id',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!['GET','HEAD'].includes(req.method)&&resource==='tickets')return res.status(409).json({error:'use_support_workflow'});
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'write'))return res.status(403).json({error:'forbidden'});
    try{
      const id=z.string().uuid().parse(req.params.id),input=businessPatch.parse(req.body);
      const record=await db.transaction(async tx=>{
        if(domainContract(resource)||resource==='employees')await lockOrganization(tx,actor.org);
        const where=and(eq(table.id,id),recordWhere(actor,resource,table,'write'));
        const [old]=await tx.select().from(table).where(where).for('update') as any[];
        if(!old)return undefined;
        if(domainContract(resource)){
          const previous=toRecord(resource,old,actor),current=previous.status;
          if(current==='completed'&&isApprovalResource(resource)&&(input.data||input.name!==undefined&&input.name!==previous.name))throw Error('terminal record immutable');
          if(input.status!==undefined&&!allowedState(resource,current,input.status,actor.role==='admin'))throw Error('invalid transition');
          if((input.name!==undefined&&input.name!==previous.name||input.data&&Object.keys(input.data).length)&&isApprovalResource(resource)&&!['draft','rejected'].includes(current))throw Error('approved data immutable');
          const merged={...previous.data,...input.data};
          const normalized=validateDomainData(resource,domainStoredData(resource,merged));
          if(input.data)input.data=normalized;
          await guardDomainMutation(tx,actor.org,resource,id,normalized,input.status??current);
          if(resource==='campaigns'&&input.status==='running'&&(!normalized.budgetMinor||Date.parse(String(normalized.endAt))<=Date.now()))throw Error('invalid campaign budget or schedule');
        }
        validateEmployeeWrite(actor,resource,input.data??{});
        await verifyReferences(tx,actor,resource,input.data??{},req.get('authorization'));
        const values=isLegacy(resource)?legacyValues(resource,input,old):{...input,...(input.data?{data:{...old.data,...input.data}}:{}),updatedAt:new Date()};
        const [row]=await tx.update(table).set(values).where(where).returning() as any[];
        await appendEvent(tx,actor,resource,id,'update');return row;
      });
      if(!record)return res.status(404).json({error:'not_found'});
      res.json(toRecord(resource,record,actor));
    }catch{res.status(400).json({error:'invalid_request'});}
  });
  return router;
}
