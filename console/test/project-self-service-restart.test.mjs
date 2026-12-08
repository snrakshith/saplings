import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {LiveProvisioning} from '../dist/server/projects/provisioning/live.js';
import {sqliteMockScm} from '../dist/server/projects/provisioning/mock-scm.js';
import {planDigest} from '../dist/server/projects/provisioning/preview.js';
import {backgroundAuthorization} from '../dist/server/projects/provisioning/worker-authorization.js';

const input={id:'restart-app',name:'Restart',category:'mobile-saas',foundation:'local',owner:'example-org',repository:'restart-app',visibility:'private'};
const files=[{path:'README.md',content:'reviewed\n'}],owners=['example-org'],snapshotDigest='a'.repeat(64);
function preview(sourceCommit){return {id:randomUUID(),input,sourceCommit,snapshotDigest,digest:planDigest(input,snapshotDigest,sourceCommit,files),manifest:[],expiresAt:999999}}
test('durable mock resumes across DB reopen after each stage and never registers live records',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pss-restart-')),path=join(dir,'store.sqlite');
 let db=new DatabaseSync(path);
 try{
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  let engine=new LiveProvisioning(db,Date.now,'mock');
  const reviewed=preview(null),key=randomUUID();let op=engine.submit('local-admin',key,reviewed,files,owners,{});
  for(let stage=0;stage<5;stage++){
   db.close();db=new DatabaseSync(path);engine=new LiveProvisioning(db,Date.now,'mock');
   assert.equal(engine.replay('local-admin',key,reviewed.id,reviewed.digest,owners).id,op.id);
   op=await engine.advance('local-admin',op.id,sqliteMockScm(db),owners,{});
  }
  assert.equal(op.state,'succeeded');assert.equal(db.prepare('SELECT count(*) n FROM project_provisioning_mock_scm').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM project_provisioning_mock_registrations').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM projects').get().n,0);
  assert.equal(db.prepare('SELECT files FROM project_provisioning_mock_pipeline').get().files,'[]');
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test('background authorization is immutable, expires and is revoked by credential rotation',()=>{
 const db=new DatabaseSync(':memory:');let now=1000;
 try{
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  const engine=new LiveProvisioning(db,()=>now),reviewed=preview('b'.repeat(40));
  const op=engine.submit('local-admin',randomUUID(),reviewed,files,owners,{'mobile-saas':snapshotDigest});
  const grant=backgroundAuthorization(db,'a'.repeat(32),()=>now);
  assert.equal(grant.permits(op),false);grant.grant('local-admin',op);assert.equal(grant.permits(op),true);
  assert.equal(grant.permits({...op,digest:'0'.repeat(64)}),false);
  assert.equal(backgroundAuthorization(db,'b'.repeat(32),()=>now).permits(op),false);
  assert.throws(()=>grant.grant('other',op));now+=600001;assert.equal(grant.permits(op),false);
 }finally{db.close();}
});

import {spawnSync} from 'node:child_process';
test('process death after durable mock create recovers the same receipt without duplicate SCM writes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pss-kill-')),path=join(dir,'store.sqlite');
 let db=new DatabaseSync(path);let op;
 try{
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL)');
  const engine=new LiveProvisioning(db,()=>1000,'mock');
  op=engine.submit('local-admin',randomUUID(),preview(null),files,owners,{});
  db.close();db=undefined;
  const liveUrl=new URL('../dist/server/projects/provisioning/live.js',import.meta.url).href;
  const mockUrl=new URL('../dist/server/projects/provisioning/mock-scm.js',import.meta.url).href;
  const child=spawnSync(process.execPath,['--input-type=module','-e',`
   import {DatabaseSync} from 'node:sqlite';
   import {LiveProvisioning} from ${JSON.stringify(liveUrl)};
   import {sqliteMockScm} from ${JSON.stringify(mockUrl)};
   const db=new DatabaseSync(${JSON.stringify(path)}),engine=new LiveProvisioning(db,()=>1000,'mock'),scm=sqliteMockScm(db);
   await engine.advance('local-admin',${JSON.stringify(op.id)},{...scm,create:async(...args)=>{await scm.create(...args);process.kill(process.pid,'SIGKILL');}},['example-org'],{});
  `],{timeout:30000});
  assert.equal(child.signal,'SIGKILL');
  db=new DatabaseSync(path);
  const resumed=new LiveProvisioning(db,()=>62000,'mock');
  assert.equal(resumed.status('local-admin',op.id).state,'running');
  assert.equal(db.prepare('SELECT count(*) n FROM project_provisioning_mock_scm').get().n,1);
  resumed.recoverMock('local-admin',op.id);
  for(let i=0;i<5;i++)op=await resumed.advance('local-admin',op.id,sqliteMockScm(db),owners,{});
  assert.equal(op.state,'succeeded');assert.equal(db.prepare('SELECT count(*) n FROM project_provisioning_mock_scm').get().n,1);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('database write lock prevents another worker from starting remote effects',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pss-lock-')),path=join(dir,'store.sqlite');
 const db=new DatabaseSync(path);let lock;
 try{
  db.exec('CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT NOT NULL); PRAGMA busy_timeout=10');
  const engine=new LiveProvisioning(db,()=>1000,'mock'),op=engine.submit('local-admin',randomUUID(),preview(null),files,owners,{});
  lock=new DatabaseSync(path);lock.exec('BEGIN IMMEDIATE');
  let writes=0;
  await assert.rejects(engine.advance('local-admin',op.id,{create:async()=>{writes++;}},owners,{}));
  assert.equal(writes,0);lock.exec('ROLLBACK');
  assert.equal(engine.status('local-admin',op.id).state,'queued');
 }finally{lock?.close();db.close();rmSync(dir,{recursive:true,force:true});}
});
