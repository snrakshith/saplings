import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {Pool} from 'pg';
import type {Server} from 'node:http';
import {WebhookService} from '@saplings/sdk/webhooks';
import {createSubscriptionIngress,type BillingEvent} from './foundation-subscription.js';
import {escalateOverdue} from './support-routes.js';
const url=process.env.SIZA_TEST_DATABASE_URL;
async function isolated(work:(pool:Pool)=>Promise<void>){
 const schema='siza_closure_'+randomUUID().replaceAll('-',''),admin=new Pool({connectionString:url});let pool:Pool|undefined;
 try{await admin.query('CREATE SCHEMA '+schema);pool=new Pool({connectionString:url,options:'-c search_path='+schema});await work(pool);}finally{if(pool)await pool.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();}
}
test('signed billing sync is transactional, tenant-bound, monotonic and retains event receipts',{skip:!url},async()=>isolated(async pool=>{
 await pool.query(`
 CREATE TABLE organizations(id uuid PRIMARY KEY,plan_key text NOT NULL,enabled_domains jsonb NOT NULL);
 CREATE TABLE siza_workspace_subscription_sync(organization_id uuid PRIMARY KEY,event_id uuid UNIQUE,revision int,state text,plan_key text,fingerprint text,updated_at timestamptz DEFAULT now());
 CREATE TABLE siza_workspace_subscription_receipts(event_id uuid PRIMARY KEY,organization_id uuid,revision int,fingerprint text,UNIQUE(organization_id,revision));
 CREATE TABLE audit_logs(organization_id uuid,actor_id uuid,action text,resource text,resource_id uuid);
 `);
 const org=randomUUID(),other=randomUUID(),secret='integration-test-key-'.repeat(3);
 await pool.query("INSERT INTO organizations VALUES($1,'old','[]'),($2,'old','[]')",[org,other]);
 const app=express();app.use(express.json());app.use('/billing',createSubscriptionIngress(pool,{SIZA_BILLING_SYNC_SECRET:secret,SIZA_BILLING_PLAN_DOMAINS:'{"pro":["cms","support"]}'}));let server:Server|undefined;
 try{
  server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const a=server.address();if(!a||typeof a==='string')throw Error('listener unavailable');
  const event:BillingEvent={eventId:randomUUID(),organizationId:org,revision:1,planKey:'pro',state:'active'};
  const call=(e:BillingEvent,sign=true)=>{const body=JSON.stringify(e),sig=new WebhookService().sign(body,secret);return fetch('http://127.0.0.1:'+a.port+'/billing',{method:'POST',headers:{'content-type':'application/json','x-sapling-timestamp':String(sig.timestamp),'x-sapling-signature':sign?sig.signature:'invalid'},body});};
  assert.equal((await call(event,false)).status,401);
  const first=await Promise.all([call(event),call(event)]);assert.deepEqual(first.map(r=>r.status),[200,200]);assert.equal((await Promise.all(first.map(r=>r.json()))).filter(r=>r.duplicate).length,1);
  assert.deepEqual((await pool.query('SELECT enabled_domains FROM organizations WHERE id=$1',[org])).rows[0].enabled_domains,['cms','support']);
  const canceled={...event,eventId:randomUUID(),revision:2,state:'canceled' as const};assert.equal((await call(canceled)).status,200);
  assert.deepEqual((await pool.query('SELECT enabled_domains FROM organizations WHERE id=$1',[org])).rows[0].enabled_domains,[]);
  assert.equal((await call(event)).status,200);assert.equal((await call({...event,revision:3})).status,409);
  assert.equal((await call({...event,organizationId:other,revision:3})).status,409);
  assert.equal((await call({...event,eventId:randomUUID(),revision:1})).status,409);
  assert.deepEqual((await pool.query('SELECT enabled_domains FROM organizations WHERE id=$1',[other])).rows[0].enabled_domains,[]);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM audit_logs')).rows[0].n,2);
 }finally{if(server)await new Promise<void>((resolve,reject)=>server!.close(e=>e?reject(e):resolve()));}
}));
test('concurrent SLA workers escalate once; paused, disabled and resolved tickets remain unchanged',{skip:!url},async()=>isolated(async pool=>{
 await pool.query(`
 CREATE TABLE organizations(id uuid PRIMARY KEY,enabled_domains jsonb);
 CREATE TABLE users(id uuid PRIMARY KEY,organization_id uuid,disabled boolean);
 CREATE TABLE tickets(id uuid PRIMARY KEY,organization_id uuid,record_owner_id uuid,status text,priority text,merged_into uuid,sla_pause jsonb,sla_escalated_at timestamptz,first_response_at timestamptz,response_due_at timestamptz,resolution_due_at timestamptz,updated_at timestamptz DEFAULT now());
 CREATE TABLE audit_logs(organization_id uuid,actor_id uuid,action text,resource text,resource_id uuid);
 CREATE TABLE siza_outbox(organization_id uuid,actor_id uuid,resource text,resource_id text,event_type text);
 `);
 const org=randomUUID(),disabled=randomUUID(),user=randomUUID(),disabledUser=randomUUID(),active=randomUUID(),paused=randomUUID(),resolved=randomUUID(),blocked=randomUUID();
 await pool.query("INSERT INTO organizations VALUES($1,'[\"support\"]'),($2,'[]')",[org,disabled]);
 await pool.query('INSERT INTO users VALUES($1,$2,false),($3,$4,false)',[user,org,disabledUser,disabled]);
 for(const [id,tenant,owner,status,pause] of [[active,org,user,'open',null],[paused,org,user,'open','{}'],[resolved,org,user,'resolved',null],[blocked,disabled,disabledUser,'open',null]])await pool.query("INSERT INTO tickets(id,organization_id,record_owner_id,status,priority,sla_pause,response_due_at,resolution_due_at) VALUES($1,$2,$3,$4,'normal',$5::jsonb,now()-interval '1 hour',now()-interval '1 hour')",[id,tenant,owner,status,pause]);
 const counts=await Promise.all([escalateOverdue(pool),escalateOverdue(pool)]);assert.equal(counts.reduce((a,b)=>a+b,0),1);assert.equal(await escalateOverdue(pool),0);
 assert.equal((await pool.query('SELECT priority FROM tickets WHERE id=$1',[active])).rows[0].priority,'urgent');assert.equal((await pool.query("SELECT count(*)::int AS n FROM tickets WHERE priority='normal'")).rows[0].n,3);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM audit_logs')).rows[0].n,1);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM siza_outbox WHERE organization_id=$1 AND actor_id=$2 AND resource_id=$3',[org,user,active])).rows[0].n,1);
}));
