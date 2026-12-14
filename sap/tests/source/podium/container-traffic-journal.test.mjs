import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SqliteContainerTrafficSelection,journaledTrafficPromotionPort} from '../dist/server/flow/container-traffic-journal.js';
import {promoteTraffic} from '../dist/server/flow/traffic-promotion.js';

const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const other={...scope,tenantId:'two'};
const signal=new AbortController().signal;
const operation=id=>({id,status:'succeeded',requestedBy:'editor',approvedBy:'operator',plan:{kind:'container',name:'api',spec:{}}});
function seed(db){db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");}

test('desired selection survives restart and rejects stale or mismatched CAS',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'podium-traffic-')),path=join(dir,'traffic.sqlite');
 let db=new DatabaseSync(path);
 try{
  seed(db);const a=new SqliteContainerTrafficSelection(db);
  assert.equal(a.select(scope,'api',0,'one',null),true);
  assert.equal(a.select(scope,'api',0,'two',null),false);
  assert.equal(a.select(scope,'api',1,'two','wrong'),false);
  assert.equal(a.select(scope,'api',1,'two','one'),true);
  db.close();db=new DatabaseSync(path);
  const b=new SqliteContainerTrafficSelection(db);
  assert.deepEqual(b.get(scope,'api'),{revision:2,operationId:'two',previousOperationId:'one'});
  assert.equal(b.get(other,'api'),null);
  assert.equal(b.get({...scope,environment:'production'},'api'),null);
  assert.equal(b.get(scope,'other-service'),null);
  assert.equal(b.select(other,'api',0,'other',null),true);
  assert.equal(b.select(scope,'api',1,'three','one'),false);
  assert.equal(b.select(scope,'api',2,'one','two'),true);
  assert.deepEqual(b.get(scope,'api'),{revision:3,operationId:'one',previousOperationId:'two'});
  assert.equal(b.get(other,'api').operationId,'other');
 }finally{db.close();await rm(dir,{recursive:true,force:true});}
});

test('promotion keeps authorization, health, abort and revision checks before selection',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  seed(db);const j=new SqliteContainerTrafficSelection(db);
  let healthy=false,allowed=true;
  const port=journaledTrafficPromotionPort(j,{
   async authorize(s,target){return allowed&&s.tenantId==='one'&&['one','two'].includes(target.id);},
   async observeHealthy(){return healthy;}
  });
  await assert.rejects(promoteTraffic(port,scope,operation('one'),'operator',0,signal));
  assert.equal(j.get(scope,'api'),null);
  healthy=true;
  await assert.rejects(promoteTraffic(port,other,operation('one'),'operator',0,signal));
  await assert.rejects(promoteTraffic(port,scope,operation('one'),'editor',0,signal));
  await assert.rejects(promoteTraffic(port,scope,operation('one'),'operator',0,AbortSignal.abort()));
  assert.equal((await promoteTraffic(port,scope,operation('one'),'operator',0,signal)).revision,1);
  const outcomes=await Promise.allSettled([
   promoteTraffic(port,scope,operation('two'),'operator',1,signal),
   promoteTraffic(port,scope,operation('two'),'operator',1,signal)
  ]);
  assert.equal(outcomes.filter(o=>o.status==='fulfilled').length,1);
  assert.equal(j.get(scope,'api').revision,2);
  allowed=false;
  await assert.rejects(promoteTraffic(port,scope,operation('one'),'operator',2,signal));
  assert.equal(j.get(scope,'api').operationId,'two');
 }finally{db.close();}
});
