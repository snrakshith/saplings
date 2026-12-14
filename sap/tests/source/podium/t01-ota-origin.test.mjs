import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {once} from 'node:events';
import {request} from 'node:http';
import {createOtaOrigin} from '../dist/server/flow/ota-origin.js';
import {stageSignedOtaRelease} from '../dist/server/flow/ota-manifest.js';
const scope={projectId:'alpha',tenantId:'one',environment:'test'};
const id='00000000-0000-0000-0000-000000000001',attempt='00000000-0000-0000-0000-000000000002';
const op={id,status:'running',requestedBy:'editor',approvedBy:'operator',updatedAt:100,plan:{kind:'mobile',name:'app',spec:{releaseKind:'ota',framework:'expo',profileId:'app',repository:'owner/repo',platform:'android',channel:'test',runtimeVersion:'1.0',commit:'a'.repeat(40),signingRef:'secret:mobile/sign'}}};
test('real signed OTA manifest and assets are served only for the bound selection',async()=>{
 const pair=generateKeyPairSync('rsa',{modulusLength:2048}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}),privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'});
 const binding={host:'ota.example.org',scope,profileId:'app',repository:'owner/repo',platform:'android',channel:'test',runtimeVersion:'1.0',keyId:'root',publicKey};
 const objects=new Map(),storage={async get(ns,key){return objects.get(JSON.stringify([ns,key]));},async put(ns,key,data){objects.set(JSON.stringify([ns,key]),{data:Buffer.from(data)});return {key,size:data.byteLength,version:'v1'};}};
 const signed=await stageSignedOtaRelease({storage,secrets:{async use(_s,_p,_r,_signal,consume){return consume(Buffer.from(privateKey));}},async binding(){return {assetOrigin:'https://'+binding.host,keyId:'root',publicKey};},async alive(){return true;}},{scope,operation:op,attemptId:attempt,fence:attempt,createdAt:100,signal:new AbortController().signal,receipt:{commit:op.plan.spec.commit,platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from('fixture-code')},assets:[]}});
 let record={...signed,operation:{...op,status:'succeeded'},attemptId:attempt,operationId:id,sourceCommit:op.plan.spec.commit};
 const server=createOtaOrigin({async selected(b){assert.equal(b.scope.tenantId,'one');return record;}},storage,[binding]);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const call=(path,headers={},method='GET')=>new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{host:binding.host,'expo-platform':'android','expo-runtime-version':'1.0',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));});req.on('error',reject);req.end();});
 try{
  const manifest=await call('/manifest');assert.equal(manifest.status,200);assert.equal(manifest.body.toString(),signed.body);assert.match(manifest.headers['expo-signature'],/keyid="root"/);
  const asset=new URL(JSON.parse(signed.body).launchAsset.url).pathname;
  assert.equal((await call(asset)).body.toString(),'fixture-code');
  assert.equal((await call(asset,{},'HEAD')).body.length,0);
  assert.equal((await call('/manifest',{'expo-platform':'ios'})).status,404);
  assert.equal((await call('/manifest',{host:'foreign.example.org'})).status,404);
  assert.equal((await call('/manifest',{},'POST')).status,405);
  assert.equal((await call('/%2e%2e')).status,400);
  assert.equal((await call(asset.replace('bundle','foreign'))).status,404);
  const old=record;record={...old,body:old.body+' ',manifestSha256:createHash('sha256').update(old.body+' ').digest('hex')};assert.equal((await call('/manifest')).status,503);
  record={...old,operation:{...old.operation,plan:{...old.operation.plan,spec:{...old.operation.plan.spec,profileId:'foreign'}}}};assert.equal((await call('/manifest')).status,503);
  record=old;for(const value of objects.values())value.data=Buffer.from('corrupt');assert.equal((await call(asset)).status,503);
  record=null;assert.equal((await call('/manifest')).status,404);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
