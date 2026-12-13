import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {Pool} from 'pg';
import type {Server} from 'node:http';
import {createIntegrationRouter} from './integration-routes.js';
import type {Actor} from './foundation-policy.js';
const url=process.env.SIZA_TEST_DATABASE_URL;
test('transactional CRM discovery is tenant-bound, replay-safe and emits exactly one event',{skip:!url},async()=>{
 const schema='siza_int_'+randomUUID().replaceAll('-','');
 const adminPool=new Pool({connectionString:url});
 let pool:Pool|undefined,server:Server|undefined;
 try{
 await adminPool.query('CREATE SCHEMA '+schema);
 pool=new Pool({connectionString:url,options:'-c search_path='+schema});
 await pool.query(`
 CREATE TABLE organizations(id uuid PRIMARY KEY);
 CREATE TABLE opportunities(id uuid PRIMARY KEY,organization_id uuid NOT NULL,record_owner_id uuid NOT NULL,name text NOT NULL,stage text NOT NULL);
 CREATE TABLE discovery_records(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,organization_id uuid NOT NULL,record_owner_id uuid NOT NULL,name text NOT NULL,status text NOT NULL,data jsonb NOT NULL);
 CREATE TABLE audit_logs(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,organization_id uuid,actor_id uuid,action text,resource text,resource_id uuid);
 CREATE TABLE siza_outbox(id uuid DEFAULT gen_random_uuid() PRIMARY KEY,organization_id uuid,actor_id uuid,resource text,resource_id text,event_type text);
 CREATE TABLE siza_integration_receipts(organization_id uuid,kind text,source_key text,fingerprint text,result jsonb,actor_id uuid,created_at timestamptz DEFAULT now(),UNIQUE(organization_id,kind,source_key));
 `);
 const org=randomUUID(),other=randomUUID(),user=randomUUID(),opportunityId=randomUUID();
 await pool.query('INSERT INTO organizations VALUES($1),($2)',[org,other]);
 await pool.query("INSERT INTO opportunities VALUES($1,$2,$3,'Discovery opportunity','discovery')",[opportunityId,org,user]);
 const actor:Actor={sub:user,org,role:'admin',grants:{},enabledDomains:['crm','presales']};
 const app=express();app.use(express.json());app.use((req,res,next)=>{res.locals.actor=req.get('x-fixture')==='other'?{...actor,org:other}:req.get('x-fixture')==='editor'?{...actor,role:'editor',grants:{crm:'write',presales:'write'}}:req.get('x-fixture')==='disabled'?{...actor,enabledDomains:['crm']}:actor;next();});app.use('/api/integrations',createIntegrationRouter(pool));
 server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const address=server.address();if(!address||typeof address==='string')throw Error('listener unavailable');
 const path='http://127.0.0.1:'+address.port+'/api/integrations/crm/discovery';
 const payload={opportunityId,requirements:'Business requirements',stakeholders:'Owner',qualification:'Qualified'};
 const invoke=(body:unknown,fixture='admin')=>fetch(path,{method:'POST',headers:{'content-type':'application/json','x-fixture':fixture},body:JSON.stringify(body)});
 assert.equal((await invoke(payload,'editor')).status,403);
 assert.equal((await invoke(payload,'disabled')).status,403);
 assert.equal((await invoke(payload,'other')).status,409);
 const responses=await Promise.all([invoke(payload),invoke(payload)]);
 assert.deepEqual(responses.map(x=>x.status),[200,200]);
 const results=await Promise.all(responses.map(x=>x.json()));
 assert.equal(results[0].discoveryId,results[1].discoveryId);assert.equal(results.filter(x=>x.replayed===true).length,1);
 assert.equal((await invoke({...payload,requirements:'different'})).status,409);
 for(const table of ['discovery_records','audit_logs','siza_outbox','siza_integration_receipts']){
  const {rows}=await pool.query('SELECT count(*)::int n FROM '+table);assert.equal(rows[0].n,1,table);
 }
 }finally{if(server)await new Promise<void>((resolve,reject)=>server!.close(e=>e?reject(e):resolve()));if(pool)await pool.end();await adminPool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await adminPool.end();}
});
