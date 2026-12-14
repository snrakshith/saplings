import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, backup } from 'node:sqlite';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RuntimeOperationStore } from '../../../dist/server/delivery/runtime-store.js';
import { runRuntimeOperation } from '../../../dist/server/delivery/runtime-worker.js';
import { probeDeliveryCapacity } from '../../../dist/server/delivery/capacity-probe.js';

const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const other={...scope,tenantId:'two'};
const plan=i=>({kind:'container',name:'api-'+i,spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),port:8080,target:'eks',runtime:'node'}});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function setup(db){
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 return new RuntimeOperationStore(db);
}
const driver={async authorize(){return true;},async execute(){return 'submitted';},async observe(){return 'verified';}};

test('disposable journal: encrypted snapshot, verified restore, scoped integrity and cleanup',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pfa-restore-'));
 const source=join(root,'source.db'), snapshot=join(root,'snapshot.db'), target=join(root,'restore.db');
 const key=randomBytes(32), iv=randomBytes(12);
 let db, restored;
 try{
  db=new DatabaseSync(source);
  const store=setup(db);
  const requested=store.request(scope,'flow','editor','restore-fixture-request-1',plan(1));
  store.transition(scope,'flow',requested.id,1,'operator','approve');
  assert.equal((await runRuntimeOperation(store,scope,'flow','worker',driver)).status,'succeeded');
  const before=store.history(scope,'flow',requested.id);
  await backup(db,snapshot);
  const raw=await readFile(snapshot), expected=digest(raw);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(raw),cipher.final()]);
  const tag=cipher.getAuthTag();
  await rm(snapshot);
  const decrypt=createDecipheriv('aes-256-gcm',key,iv);decrypt.setAuthTag(tag);
  const restoredBytes=Buffer.concat([decrypt.update(encrypted),decrypt.final()]);
  assert.equal(digest(restoredBytes),expected);
  await writeFile(target,restoredBytes,{flag:'wx'});
  restored=new DatabaseSync(target);
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  const restoredStore=new RuntimeOperationStore(restored);
  assert.equal(restoredStore.list(scope,'flow')[0].status,'succeeded');
  assert.deepEqual(restoredStore.history(scope,'flow',requested.id),before);
  assert.equal(restoredStore.list(other,'flow').length,0);
  assert.throws(()=>restoredStore.transition(other,'flow',requested.id,1,'operator','approve'));
 }finally{
  restored?.close();db?.close();key.fill(0);
  await rm(root,{recursive:true,force:true});
 }
 await assert.rejects(access(root));
});

test('bounded capacity exercises the actual journal and worker with an explicit provider fixture',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const store=setup(db);
  const samples=12;
  for(let i=0;i<samples;i++){
   const row=store.request(scope,'flow','editor','capacity-fixture-request-'+i,plan(i));
   store.transition(scope,'flow',row.id,1,'operator','approve');
  }
  const result=await probeDeliveryCapacity(async (_index,signal)=>{
   assert.equal((await runRuntimeOperation(store,scope,'flow','worker',driver,signal))?.status,'succeeded');
  },{samples,concurrency:3,timeoutMs:5000,p95BudgetMs:5000,maxErrors:0},new AbortController().signal);
  assert.equal(result.passed,true);
  assert.equal(result.completed,samples);
  assert.equal(store.list(scope,'flow').filter(x=>x.status==='succeeded').length,samples);
  assert.equal(store.list(other,'flow').length,0);
  assert.equal(store.claim(scope,'flow','worker'),null);
 }finally{db.close();}
});
