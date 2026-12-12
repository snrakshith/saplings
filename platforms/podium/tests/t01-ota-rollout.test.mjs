import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
import {createFixtureOtaRollout,otaCandidateSelected} from '../dist/server/flow/ota-fixture-rollout.js';
import {createExpoOtaDriver} from '../dist/server/flow/ota-driver.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'},signal=new AbortController().signal;
test('durable fixture OTA publication and staged selection, restart, rollback and asset retention',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'ota-rollout-')),file=join(dir,'runtime.sqlite');let db;
 try{
  db=new DatabaseSync(file);db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  let now=1000,store=new RuntimeOperationStore(db,()=>now);
  const pair=generateKeyPairSync('rsa',{modulusLength:2048}),publicKey=pair.publicKey.export({format:'pem',type:'spki'}),privateKey=pair.privateKey.export({format:'pem',type:'pkcs8'});
  const binding={host:'ota.example.org',scope,profileId:'app',repository:'owner/repo',platform:'android',channel:'test',runtimeVersion:'1.0',keyId:'root',publicKey};
  const objects=new Map(),storage={async get(ns,key){return objects.get(JSON.stringify([ns,key]));},async put(ns,key,data){objects.set(JSON.stringify([ns,key]),{data:Buffer.from(data)});return {key,size:data.length,version:'v1'};}};
  assert.throws(()=>createFixtureOtaRollout(db,storage,[{...binding,scope:{...scope,environment:'production'}}]));
  let fixture=createFixtureOtaRollout(db,storage,[binding],()=>now);
  store.createMobileProfile(scope,'editor',{id:'app',name:'App',repository:'owner/repo',framework:'expo'});
  async function build(ch){
   const p=store.request(scope,'flow','editor','ota-fixture-'+ch.repeat(20),{kind:'mobile',name:'app',spec:{profileId:'app',repository:'owner/repo',platform:'android',framework:'expo',channel:'test',runtimeVersion:'1.0',releaseKind:'ota',commit:ch.repeat(40),signingRef:'secret:mobile/sign',rolloutPercent:25}});
   store.transition(scope,'flow',p.id,1,'operator','approve');const claim=store.claim(scope,'flow','worker');
   const host={...fixture.publication,storage,secrets:{async use(_s,_p,_r,_sig,consume){return consume(Buffer.from(privateKey));}},async authorize(){return true;},async alive(x){return store.heartbeat(scope,'flow',p.id,x.fence);},async binding(){return {assetOrigin:'https://'+binding.host,keyId:'root',publicKey};},async exportBundle(){return {commit:ch.repeat(40),platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from(ch)},assets:[]};}};
   const driver=createExpoOtaDriver(host),input={scope,operation:claim.operation,fence:claim.token,signal};
   assert.equal(await driver.execute(input),'submitted');assert.equal(await driver.observe(input),'verified');
   const done=store.settle(scope,'flow',p.id,claim.token,'worker','succeeded');
   return done;
  }
  const authorize=async()=>{};
  const first=await build('a');
  assert.equal(await fixture.source.selected(binding,signal),null);
  await assert.rejects(fixture.port.select(scope,first,'editor',0,100,authorize),/Independent/);
  await fixture.port.select(scope,first,'operator',0,100,authorize);
  const original=await fixture.source.selected(binding,signal);
  const second=await build('b');
  await fixture.port.select(scope,second,'operator',1,25,authorize);
  assert.equal((await fixture.source.selected(binding,signal)).operationId,first.id);
  const k=JSON.stringify([JSON.stringify([scope.projectId,scope.tenantId,scope.environment]),binding.profileId,binding.repository,binding.platform,binding.channel,binding.runtimeVersion]);
  const devices=Array.from({length:200},(_,i)=>'fixture-device-'+String(i).padStart(4,'0'));
  const yes=devices.find(d=>otaCandidateSelected(k,d,25)),no=devices.find(d=>!otaCandidateSelected(k,d,25));assert.ok(yes&&no);
  assert.equal((await fixture.source.selected(binding,signal,yes)).operationId,second.id);
  assert.equal((await fixture.source.selected(binding,signal,no)).operationId,first.id);
  await assert.rejects(fixture.port.select(scope,second,'operator',1,50,authorize),/revision conflict/);
  db.close();db=new DatabaseSync(file);store=new RuntimeOperationStore(db,()=>now);fixture=createFixtureOtaRollout(db,storage,[binding],()=>now);
  assert.equal((await fixture.port.view(scope,second)).selection.revision,2);
  assert.equal((await fixture.source.selected(binding,signal,yes)).operationId,second.id);
  assert.equal((await fixture.port.view({...scope,tenantId:'two'},second)).state,'unavailable');
  const secondManifest=await fixture.source.selected(binding,signal,yes);
  await fixture.port.select(scope,first,'operator',2,100,authorize);
  assert.equal((await fixture.source.selected(binding,signal,yes)).operationId,first.id);
  assert.equal((await fixture.source.asset(binding,new URL(JSON.parse(secondManifest.body).launchAsset.url).pathname,signal)).operationId,second.id);
  assert.equal((await fixture.source.asset(binding,new URL(JSON.parse(original.body).launchAsset.url).pathname,signal)).operationId,first.id);
  await assert.rejects(fixture.port.select(scope,second,'operator',3,50,async()=>{throw Error('denied');}),/denied/);
  assert.equal((await fixture.port.view(scope,second)).selection.revision,3);
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
