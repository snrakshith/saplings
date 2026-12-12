import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {generateKeyPairSync} from 'node:crypto';
import {createFixtureOtaRollout} from '../dist/server/flow/ota-fixture-rollout.js';
import {createExpoOtaDriver} from '../dist/server/flow/ota-driver.js';
import {createOtaOrigin} from '../dist/server/flow/ota-origin.js';
import {request} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deliveryClient} from '@saplings/sdk/delivery';
import {InMemoryStorage} from '@saplings/sdk';
import {WebsiteStore} from '../dist/server/flow/website-store.js';
import {runWebsiteJob} from '../dist/server/flow/website-worker.js';
import {deliveryPlatformRoutes} from '../dist/server/routes/delivery-platform.js';
import {RuntimeOperationStore} from '../dist/server/delivery/runtime-store.js';
import {runRuntimeOperation} from '../dist/server/delivery/runtime-worker.js';
import {createReconciliationRouter} from '../dist/server/delivery/reconciliation-router.js';
import {operatorMayAccess} from '../dist/server/middleware/operator-policy.js';
import {createT01MockInfrastructure} from './fixtures/t01-mock-infrastructure.mjs';
const scope={projectId:'alpha',tenantId:'one',environment:'test'};
test('canonical SDK → HTTP routes → SQLite → worker → durable fixture → dashboard and recovery',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'t01-http-'));
 const db=new DatabaseSync(join(dir,'journal.sqlite'));
 let server,origin,fixture;
 try{
  db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
  const store=new RuntimeOperationStore(db),websites=new WebsiteStore(db),storage=new InMemoryStorage();
  const pair=generateKeyPairSync('rsa',{modulusLength:2048}),publicKey=pair.publicKey.export({format:'pem',type:'spki'}),privateKey=pair.privateKey.export({format:'pem',type:'pkcs8'});
  const binding={host:'ota.example.org',scope,profileId:'mobile',repository:'owner/repo',platform:'android',channel:'test',runtimeVersion:'1.0',keyId:'root',publicKey};
  const ota=createFixtureOtaRollout(db,storage,[binding]);
  fixture=createT01MockInfrastructure(join(dir,'provider.sqlite'),scope);
  const profiles=Object.fromEntries(['container:eks','mobile:ota','database:postgres','backup','restore','resize','rotate','delete','scheduled-job'].map(key=>[key,fixture.reconciliation]));
  const app=express();
  app.use(express.json());
  // Local test identity seam only. No production auth replacement.
  app.use((req,res,next)=>{
   const id=req.get('x-fixture-actor'),role=id==='editor'?'editor':id==='operator'?'operator':'viewer';
   const grant={id:id||'viewer',role,projects:['alpha'],projectEnvironments:{alpha:['test']}};
   if(!operatorMayAccess(grant,req.method,req.path))return res.status(403).json({error:'Forbidden'});
   res.locals.consoleOperator=grant;next();
  });
  const tenants={async tenant(project,tenant){if(!db.prepare('SELECT 1 FROM tenants WHERE project_id=? AND id=?').get(project,tenant))throw Object.assign(Error('Not found'),{status:404});return {id:tenant};}};
  app.use(deliveryPlatformRoutes(tenants,websites,store,undefined,createReconciliationRouter(profiles),fixture.observations,fixture.diagnostics,ota.port));
  app.use((err,_req,res,_next)=>res.status(err.status||500).json({error:err.message}));
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const client=(actor,s=scope)=>deliveryClient(s,async(path,method,body,signal)=>{
   const res=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{'content-type':'application/json','x-fixture-actor':actor},...(body===undefined?{}:{body:JSON.stringify(body)}),signal});
   if(!res.ok)throw Error('HTTP '+res.status);return res.json();
  });
  const editor=client('editor'),operator=client('operator'),viewer=client('viewer'),foreign=client('viewer',{...scope,tenantId:'two'});
  assert.equal((await viewer.discover()).environment,'test');
  const sitePlan={repository:'owner/repo',commit:'a'.repeat(40),framework:'static',root:'.',output:'public'};
  const site=await editor.requestWebsite(sitePlan,'t01-website-request-0001');
  assert.equal((await editor.requestWebsite(sitePlan,'t01-website-request-0001')).id,site.id);
  await assert.rejects(editor.approveWebsite(site.id),/403/);
  await operator.approveWebsite(site.id);
  const built=await runWebsiteJob(websites,scope,{async build(){return {checkedOutCommit:sitePlan.commit,files:[{path:'index.html',data:Buffer.from('<h1>Fixture site</h1>')}]};}},storage);
  assert.equal(built.release.status,'ready');
  assert.equal((await operator.selectWebsite(site.id,0)).releaseId,site.id);
  assert.equal((await viewer.websiteRelease(site.id)).status,'ready');
  assert.equal((await viewer.websites()).releases.length,1);
  assert.equal((await foreign.websites()).releases.length,0);
  assert.equal((await viewer.websiteRelease(site.id)).artifactPrefix,null);
  let count=0;
  async function deliver(domain,plan,{uncertain=false}={}){
   const idem='t01-fixture-request-'+String(++count).padStart(4,'0');
   const op=await editor.requestDomainOperation(plan,idem);
   assert.equal((await editor.requestDomainOperation(plan,idem)).id,op.id);
   await assert.rejects(viewer.transition(domain,op.id,'approve',1),/403/);
   await assert.rejects(editor.transition(domain,op.id,'approve',1),/403/);
   await operator.transition(domain,op.id,'approve',1);
   fixture.setObservationUnavailable(uncertain);
   const result=await runRuntimeOperation(store,scope,domain,'fixture-worker',fixture.driver);
   assert.equal(result.status,uncertain?'unknown':'succeeded');
   fixture.setObservationUnavailable(false);
   if(uncertain){
    await assert.rejects(operator.reconcile(domain,op.id,1),/409/);
    assert.equal((await operator.reconcile(domain,op.id,result.revision)).status,'succeeded');
   }
   assert.equal((await viewer.operation(domain,op.id)).status,'succeeded');
   await assert.rejects(foreign.operation(domain,op.id),/404/);
   assert.ok((await viewer.history(domain,op.id)).length>=4);
   return op;
  }
  const image='registry.example.org/app@sha256:'+'a'.repeat(64);
  const container=await deliver('flow',{kind:'container',name:'api',spec:{image,port:8080,target:'eks',runtime:'node'}},{uncertain:true});
  await editor.createMobileProfile({id:'mobile',name:'Mobile',repository:'owner/repo',framework:'expo'});
  const mobile=await editor.requestDomainOperation({kind:'mobile',name:'mobile',spec:{profileId:'mobile',repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',releaseKind:'ota',runtimeVersion:'1.0',channel:'test',signingRef:'secret:mobile/signing',rolloutPercent:25}},'t01-signed-ota-0001');
  await operator.transition('flow',mobile.id,'approve',1);
  const driver=createExpoOtaDriver({...ota.publication,storage,secrets:{async use(_s,_p,_r,_sig,consume){return consume(Buffer.from(privateKey));}},async authorize(){return true;},async alive(x){return store.heartbeat(scope,'flow',mobile.id,x.fence);},async binding(){return {assetOrigin:'https://'+binding.host,keyId:'root',publicKey};},async exportBundle(){return {commit:'a'.repeat(40),platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from('mock bundle')},assets:[]};}});
  assert.equal((await runRuntimeOperation(store,scope,'flow','fixture-ota-worker',driver)).status,'succeeded');
  assert.equal((await viewer.otaRollout(mobile.id)).published,true);
  assert.equal((await viewer.otaRollout(mobile.id)).selection,null);
  await assert.rejects(viewer.selectOtaRollout(mobile.id,0,100),/403/);
  await assert.rejects(editor.selectOtaRollout(mobile.id,0,100),/403/);
  await assert.rejects(foreign.otaRollout(mobile.id),/404/);
  assert.equal((await operator.selectOtaRollout(mobile.id,0,100)).selection.percent,100);
  await assert.rejects(operator.selectOtaRollout(mobile.id,0,25),/409/);
  origin=createOtaOrigin(ota.source,storage,[binding]).listen(0,'127.0.0.1');await once(origin,'listening');
  const read=path=>new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port:origin.address().port,path,headers:{host:binding.host,'expo-platform':'android','expo-runtime-version':'1.0'}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks).toString()}));});req.on('error',reject);req.end();});
  const manifest=await read('/manifest');assert.equal(manifest.status,200);
  assert.equal((await read(new URL(JSON.parse(manifest.body).launchAsset.url).pathname)).body,'mock bundle');
  const service={id:'orders',name:'Orders',repository:'Owner/Orders'};
  await assert.rejects(viewer.createAltairService(service),/403/);
  const registered=await editor.createAltairService(service);
  assert.equal(registered.repository,'owner/orders');
  assert.deepEqual(await editor.createAltairService(service),registered);
  assert.deepEqual(await viewer.altairServices(),[registered]);
  assert.deepEqual(await foreign.altairServices(),[]);
  await assert.rejects(editor.createAltairService({...service,repository:'foreign/repo'}),/409/);
  await assert.rejects(editor.requestDomainOperation({kind:'database',name:'invalid',spec:{engine:'postgres',plan:'dev',serviceId:'missing'}},'missing-service-123456'),/409/);
  const database=await deliver('altair',{kind:'database',name:'db',spec:{engine:'postgres',plan:'dev',storageGiB:10,serviceId:'orders'}});
  assert.equal((await viewer.operation('altair',database.id)).plan.spec.serviceId,'orders');
  const backup=await deliver('altair',{kind:'backup',name:'backup',spec:{resourceId:database.id,encryptionRef:'secret:backup/key'}});
  await deliver('altair',{kind:'restore',name:'restore',spec:{resourceId:database.id,backupId:backup.id,targetName:'restored'}});
  await deliver('altair',{kind:'resize',name:'resize',spec:{resourceId:database.id,storageGiB:20}});
  await deliver('altair',{kind:'rotate',name:'rotate',spec:{resourceId:database.id}});
  await deliver('altair',{kind:'delete',name:'delete',spec:{resourceId:database.id,retainDays:7}});
  await deliver('altair',{kind:'scheduled-job',name:'job',spec:{image,schedule:'0 2 * * *',serviceId:'orders'}});
  assert.equal(fixture.count(),8);
  const dashboard=await viewer.dashboard('flow');
  assert.equal(dashboard.counts.reduce((n,row)=>n+row.count,0),2);
  assert.equal((await viewer.dashboard('altair')).counts.reduce((n,row)=>n+row.count,0),7);
  assert.deepEqual((await foreign.dashboard('flow')).counts,[]);
  assert.equal((await viewer.observations('flow')).mode,'fixture');
  assert.equal((await viewer.diagnostics('flow',container.id)).mode,'fixture');
  assert.equal(JSON.stringify(await viewer.operation('flow',mobile.id)).includes('secret:mobile/signing'),false);
  assert.equal((await viewer.operationsPage('altair',{resourceId:database.id})).operations.length,5);
 }finally{
  if(origin){origin.closeAllConnections();await new Promise(resolve=>origin.close(resolve));}
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  fixture?.close();db.close();rmSync(dir,{recursive:true,force:true});
 }
});
