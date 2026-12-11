import { Router } from 'express';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { and, eq, desc } from 'drizzle-orm';
import { z } from 'zod';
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
  const merged={...(meta.data??{}),...data};
  const visible=resource==='employees'&&actor&&!can(actor,'hrms-private','read')?employeePublicFields(merged):merged;
  return {id:row.id,organizationId:row.organizationId,recordOwnerId:row.recordOwnerId,name:row.name??row.title??row.subject??meta.displayName??row.id,status:row.status??row.stage??meta.lifecycleStatus??'draft',data:visible,createdAt:row.createdAt};
}
export function legacyValues(resource:string,input:z.infer<typeof businessPatch>,old?:any){
  const fields=legacyFields[resource]??[];
  const values:Record<string,unknown>={};
  const data={...(old?.metadata?.data??{}),...(input.data??{})};
  for(const k of fields)if(Object.hasOwn(input.data??{},k)){
    const v=input.data![k];if(typeof v!=='string'||v.length>4096)throw Error('invalid field');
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
export async function verifyReferences(tx:any,actor:Actor,resource:string,data:Record<string,unknown>){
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
  router.get('/:resource',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'read'))return res.status(403).json({error:'forbidden'});
    try{const rows=await db.select().from(table).where(recordWhere(actor,resource,table,'read')).orderBy(desc(table.createdAt),desc(table.id)).limit(100);
      res.json(rows.map(row=>toRecord(resource,row,actor)));
    }catch{res.status(500).json({error:'internal_error'});}
  });
  router.post('/:resource',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'write'))return res.status(403).json({error:'forbidden'});
    try{
      const input=businessInput.parse(req.body);
      const record=await db.transaction(async tx=>{
        validateEmployeeWrite(actor,resource,input.data??{});
        await verifyReferences(tx,actor,resource,input.data??{});
        const values=isLegacy(resource)?legacyValues(resource,input):input;
        const [row]=await tx.insert(table).values({...values,organizationId:actor.org,...(ownedResources.has(resource)?{recordOwnerId:actor.sub}:{})}).returning() as any[];
        await appendEvent(tx,actor,resource,row.id,'create');return row;
      });
      res.status(201).json(toRecord(resource,record,actor));
    }catch{res.status(400).json({error:'invalid_request'});}
  });
  router.patch('/:resource/:id',async(req,res)=>{
    const resource=req.params.resource,table=tableFor(resource),actor=res.locals.actor as Actor;
    if(!table)return res.status(404).json({error:'unknown_resource'});
    if(!canResource(actor,resource,'write'))return res.status(403).json({error:'forbidden'});
    try{
      const id=z.string().uuid().parse(req.params.id),input=businessPatch.parse(req.body);
      const record=await db.transaction(async tx=>{
        const where=and(eq(table.id,id),recordWhere(actor,resource,table,'write'));
        const [old]=await tx.select().from(table).where(where).for('update') as any[];
        if(!old)return undefined;
        validateEmployeeWrite(actor,resource,input.data??{});
        await verifyReferences(tx,actor,resource,input.data??{});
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
