import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {createExpoOtaDriver} from '../dist/server/flow/ota-driver.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'};
const operation={id:'00000000-0000-0000-0000-000000000001',status:'running',requestedBy:'developer',approvedBy:'operator',updatedAt:100,plan:{kind:'mobile',name:'app',spec:{releaseKind:'ota',framework:'expo',platform:'android',commit:'a'.repeat(40),runtimeVersion:'1.0',channel:'staging',signingRef:'secret:mobile/sign'}}};
const input={scope,operation,fence:'00000000-0000-0000-0000-000000000002',signal:new AbortController().signal};
const pair=generateKeyPairSync('rsa',{modulusLength:2048}),publicKey=pair.publicKey.export({type:'spki',format:'pem'}),privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'});
function fixture(){
 const assets=new Map(),records=new Map(),calls={exports:0,publishes:0};
 const key=x=>JSON.stringify([x.scope,x.operation.id]);
 const host={
  async authorize(s){return s.tenantId==='one';},
  async alive(x){return x.fence===input.fence&&x.scope.tenantId==='one'&&!x.signal.aborted;},
  async binding(s){return s.tenantId==='one'?{assetOrigin:'https://assets.example.org',keyId:'root',publicKey}:null;},
  async exportBundle(){calls.exports++;return {commit:'a'.repeat(40),platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from('code')},assets:[]};},
  storage:{async get(ns,k){return assets.get(JSON.stringify([ns,k]));},async put(ns,k,data){assets.set(JSON.stringify([ns,k]),{data:Buffer.from(data)});return {key:k,size:data.byteLength,version:'v1'};}},
  secrets:{async use(_s,_p,_r,_signal,consume){const bytes=Buffer.from(privateKey);try{return await consume(bytes);}finally{bytes.fill(0);}}},
  async publish(x,record){calls.publishes++;records.set(key(x),structuredClone(record));return 'submitted';},
  async readPublished(x){return records.get(key(x))??null;}
 };
 return {host,calls,records,key};
}
test('explicit OTA driver signs before publication and independently verifies persisted selection',async()=>{
 const {host,calls}=fixture(),driver=createExpoOtaDriver(host);
 assert.equal(await driver.authorize(scope,operation),true);
 assert.equal(await driver.execute(input),'submitted');
 assert.equal(calls.publishes,1);
 // New driver instance: no process-local receipt cache is required for observation.
 assert.equal(await createExpoOtaDriver(host).observe(input),'verified');
 assert.equal(await driver.observe({...input,scope:{...scope,tenantId:'two'}}),'unknown');
});
test('OTA driver denies same-actor approval and wrong fence and rejects tampered observation',async()=>{
 const {host,calls,records,key}=fixture(),driver=createExpoOtaDriver(host);
 assert.equal(await driver.execute({...input,operation:{...operation,approvedBy:'developer'}}),'rejected-before-write');
 assert.equal(await driver.execute({...input,fence:'bad'}),'rejected-before-write');
 assert.equal(calls.exports,0);
 assert.equal(await driver.execute(input),'submitted');
 const record=records.get(key(input));records.set(key(input),{...record,body:record.body+' '});
 assert.equal(await driver.observe(input),'unknown');
});
