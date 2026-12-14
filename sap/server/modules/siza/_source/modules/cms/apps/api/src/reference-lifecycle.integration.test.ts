import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {lockReferenceGraph,hasIncomingRelations} from './reference-lifecycle.js';
const url=process.env.SIZA_TEST_DATABASE_URL;
test('declared CMS relations block destructive lifecycle actions without crossing tenants',{skip:!url},async()=>{
 const schema='siza_cms_'+randomUUID().replaceAll('-',''),admin=new Pool({connectionString:url});let pool:Pool|undefined;
 try{
  await admin.query('CREATE SCHEMA '+schema);pool=new Pool({connectionString:url,options:'-c search_path='+schema});
  await pool.query(`CREATE TABLE cms_models(organization_id uuid,slug text,fields jsonb);
  CREATE TABLE cms_entries(id uuid PRIMARY KEY,organization_id uuid,model text,archived boolean DEFAULT false,data jsonb,published_data jsonb,published_version integer);
  CREATE TABLE cms_templates(organization_id uuid,model text,data jsonb);`);
  const db=drizzle(pool),org=randomUUID(),other=randomUUID(),target=randomUUID(),draft=randomUUID(),published=randomUUID(),external=randomUUID();
  const fields={ref:{type:'relation',targetModel:'article'},nested:{type:'component',fields:{ref:{type:'relation',targetModel:'article'}}},text:{type:'text'}};
  await pool.query("INSERT INTO cms_models VALUES($1,'source',$3),($2,'source',$3)",[org,other,JSON.stringify(fields)]);
  const check=(publishedOnly:boolean)=>db.transaction(async tx=>{await lockReferenceGraph(tx,org);return hasIncomingRelations(tx,org,'article',target,publishedOnly);});
  await pool.query("INSERT INTO cms_entries(id,organization_id,model,data) VALUES($1,$2,'source',$3),($4,$5,'source',$6)",[draft,org,JSON.stringify({text:target}),external,other,JSON.stringify({ref:target})]);
  assert.equal(await check(false),false);
  await pool.query('UPDATE cms_entries SET data=$2 WHERE id=$1',[draft,JSON.stringify({nested:{ref:target}})]);
  assert.equal(await check(false),true);assert.equal(await check(true),false);
  await pool.query("INSERT INTO cms_entries(id,organization_id,model,data,published_data,published_version) VALUES($1,$2,'source','{}',$3,1)",[published,org,JSON.stringify({ref:target})]);
  assert.equal(await check(true),true);
  await pool.query('UPDATE cms_entries SET archived=true WHERE id IN ($1,$2)',[draft,published]);
  assert.equal(await check(false),false);
  await pool.query("INSERT INTO cms_templates VALUES($1,'source',$2)",[org,JSON.stringify({ref:target})]);
  assert.equal(await check(false),true);assert.equal(await check(true),false);
 }finally{if(pool)await pool.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();}
});
