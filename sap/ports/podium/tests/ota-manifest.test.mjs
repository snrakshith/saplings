import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {stageSignedOtaRelease,verifyOtaManifest} from '../dist/server/flow/ota-manifest.js';

const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const operation={id:'00000000-0000-0000-0000-000000000001',status:'running',plan:{kind:'mobile',name:'app',spec:{releaseKind:'ota',framework:'expo',platform:'android',commit:'a'.repeat(40),runtimeVersion:'1.0',channel:'staging',signingRef:'secret:mobile/sign'}}};
const input=()=>({scope,operation,attemptId:'00000000-0000-0000-0000-000000000002',fence:'00000000-0000-0000-0000-000000000003',createdAt:1,signal:new AbortController().signal,receipt:{commit:'a'.repeat(40),platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from('bundle')},assets:[{key:'logo',contentType:'image/png',fileExtension:'.png',data:Buffer.from('logo')}]}});
const pair=generateKeyPairSync('rsa',{modulusLength:2048});
const pem=pair.publicKey.export({type:'spki',format:'pem'}),privatePem=pair.privateKey.export({type:'pkcs8',format:'pem'});
function fixture(){
 const stored=new Map(),calls={writes:0,signs:0};
 const host={
  async binding(s){return s.tenantId==='one'?{assetOrigin:'https://assets.example.org',keyId:'root',publicKey:pem}:null;},
  async alive(x){return x.scope.tenantId==='one'&&!x.signal.aborted;},
  storage:{async get(ns,key){return stored.get(JSON.stringify([ns,key]));},async put(ns,key,data){calls.writes++;stored.set(JSON.stringify([ns,key]),{data:Buffer.from(data)});return {key,size:data.byteLength,version:'v1'};}},
  secrets:{async use(s,purpose,reference,signal,consume){assert.deepEqual(s,scope);assert.equal(purpose,'mobile-signing');assert.equal(reference,'secret:mobile/sign');calls.signs++;const bytes=Buffer.from(privatePem);try{return await consume(bytes);}finally{bytes.fill(0);}}}
 };
 return {host,stored,calls};
}
test('OTA stages exact scoped assets and signs verified Expo manifest bytes',async()=>{
 const {host,calls,stored}=fixture(),request=input(),result=await stageSignedOtaRelease(host,request);
 const manifest=JSON.parse(result.body);
 assert.equal(manifest.id,request.attemptId);assert.equal(manifest.runtimeVersion,'1.0');
 assert.equal(manifest.launchAsset.hash,createHash('sha256').update('bundle').digest('base64url'));
 assert.equal(manifest.assets[0].fileExtension,'.png');
 assert.equal(verifyOtaManifest(result.body,result.signature,pem),true);
 assert.equal(verifyOtaManifest(result.body+' ',result.signature,pem),false);
 assert.equal(calls.writes,2);assert.equal(calls.signs,1);assert.equal(stored.size,2);
 assert.equal((await stageSignedOtaRelease(host,request)).body,result.body);
 assert.equal(calls.writes,2);
});
test('OTA denies cross-scope, wrong export commit and duplicate keys before storage',async()=>{
 const {host,calls}=fixture(),request=input();
 await assert.rejects(stageSignedOtaRelease(host,{...request,scope:{...scope,tenantId:'two'}}));
 await assert.rejects(stageSignedOtaRelease(host,{...request,receipt:{...request.receipt,commit:'b'.repeat(40)}}));
 await assert.rejects(stageSignedOtaRelease(host,{...request,receipt:{...request.receipt,assets:[request.receipt.launchAsset]}}));
 assert.equal(calls.writes,0);assert.equal(calls.signs,0);
});
test('OTA fails closed on corrupted storage, cancellation and mismatched signing key',async()=>{
 const first=fixture(),get=first.host.storage.get;
 first.host.storage.get=async(...args)=>{const value=await get(...args);return value?{data:Buffer.from('tampered')}:value;};
 await assert.rejects(stageSignedOtaRelease(first.host,input()));assert.equal(first.calls.signs,0);
 const second=fixture(),controller=new AbortController(),put=second.host.storage.put;
 second.host.storage.put=async(...args)=>{const value=await put(...args);controller.abort();return value;};
 await assert.rejects(stageSignedOtaRelease(second.host,{...input(),signal:controller.signal}));assert.equal(second.calls.signs,0);
 const third=fixture(),other=generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({type:'spki',format:'pem'});
 third.host.binding=async()=>({assetOrigin:'https://assets.example.org',keyId:'root',publicKey:other});
 await assert.rejects(stageSignedOtaRelease(third.host,input()));
});
