import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {processOne,replayDeadEvent} from './foundation-events.js';
const url=process.env.SIZA_TEST_DATABASE_URL;
test('durable consumer deduplication, concurrent drain and tenant replay fence',{skip:!url},async()=>{
 const schema='siza_test_'+randomUUID().replaceAll('-','');
 const admin=new Pool({connectionString:url});
 let pool:Pool|undefined;
 try{
  await admin.query('CREATE SCHEMA '+schema);
  pool=new Pool({connectionString:url,options:'-c search_path='+schema});
  await pool.query(`
   CREATE TABLE organizations(id uuid PRIMARY KEY);
   CREATE TABLE siza_outbox(id uuid PRIMARY KEY,organization_id uuid NOT NULL,actor_id uuid NOT NULL,resource text NOT NULL,resource_id text NOT NULL,event_type text NOT NULL,version integer NOT NULL DEFAULT 1,created_at timestamptz DEFAULT now(),attempts integer DEFAULT 0,available_at timestamptz DEFAULT now(),delivered_at timestamptz,dead_at timestamptz);
   CREATE TABLE siza_event_receipts(event_id uuid NOT NULL,consumer text NOT NULL,organization_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(event_id,consumer));
   CREATE TABLE siza_workspace_notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),event_id uuid NOT NULL UNIQUE,sdk_id text NOT NULL UNIQUE,body text NOT NULL,read_at timestamptz,organization_id uuid NOT NULL,recipient_id uuid NOT NULL,resource text NOT NULL,resource_id text NOT NULL,event_type text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
  `);
  const event=randomUUID(),org=randomUUID(),user=randomUUID(),resource=randomUUID(),other=randomUUID();
  await pool.query('INSERT INTO organizations(id) VALUES($1)',[org]);
  await pool.query("INSERT INTO siza_outbox(id,organization_id,actor_id,resource,resource_id,event_type) VALUES($1,$2,$3,'contacts',$4,'business.create')",[event,org,user,resource]);
  await Promise.all([processOne(pool),processOne(pool)]);
  const initial = await pool.query('SELECT delivered_at,attempts FROM siza_outbox WHERE id=$1',[event]);
  assert.ok(initial.rows[0].delivered_at, 'Initial event must be delivered before replay');
  assert.equal(initial.rows[0].attempts,0,'Projection must succeed without retry');
  // Simulate duplicate delivery of an already consumed durable envelope.
  await pool.query('UPDATE siza_outbox SET delivered_at=NULL WHERE id=$1',[event]);
  assert.equal(await processOne(pool),true);
  const {rows}=await pool.query('SELECT * FROM siza_workspace_notifications');
  assert.equal(rows.length,1);assert.equal(rows[0].recipient_id,user);assert.equal(rows[0].organization_id,org);assert.match(rows[0].sdk_id,/^event:/);
  const dead=randomUUID();
  await pool.query("INSERT INTO siza_outbox(id,organization_id,actor_id,resource,resource_id,event_type,dead_at,attempts) VALUES($1,$2,$3,'contacts',$4,'business.update',now(),8)",[dead,org,user,resource]);
  assert.equal(await replayDeadEvent(pool,{sub:user,org:other,role:'admin',grants:{}},dead),false);
  assert.equal(await replayDeadEvent(pool,{sub:user,org,role:'viewer',grants:{}},dead),false);
  assert.equal(await replayDeadEvent(pool,{sub:user,org,role:'admin',grants:{}},dead),true);
  assert.equal(await processOne(pool),true);
  const {rows:counts}=await pool.query('SELECT count(*)::integer AS n FROM siza_workspace_notifications');
  assert.equal(counts[0].n,2);
 }finally{if(pool)await pool.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();}
});
