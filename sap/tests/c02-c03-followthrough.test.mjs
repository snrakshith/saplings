import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateTemplate} from '../server/modules/podium/templates/generate.ts';
import {otaCandidateSelected} from '../server/modules/podium/delivery/ota-cohort.ts';
test('all generated archives round-trip independently against their manifests',()=>{
 for(const category of ['api-as-a-service','internal-enterprise-tools','mobile-saas']){
  const g=generateTemplate(category,{name:'qualification-app',foundation:category==='mobile-saas'?'local':'starter'});
  const files=new Map();let offset=0;
  const read=(b,start,end)=>b.subarray(start,end).toString('ascii').split('\0')[0];
  while(offset+512<=g.archive.length){
   const header=g.archive.subarray(offset,offset+512);if(header.every(x=>x===0))break;
   assert.equal(read(header,156,157),'0');assert.equal(read(header,257,263),'ustar');
   const prefix=read(header,345,500),name=read(header,0,100),path=prefix?prefix+'/'+name:name;
   const bytes=parseInt(read(header,124,136),8);assert.ok(Number.isSafeInteger(bytes)&&bytes>=0);
   const payload=g.archive.subarray(offset+512,offset+512+bytes);assert.equal(payload.length,bytes);assert.ok(!files.has(path));files.set(path,payload);
   offset+=512+Math.ceil(bytes/512)*512;
  }
  assert.ok(g.archive.subarray(offset).every(x=>x===0));
  const manifest=JSON.parse(files.get('saplings-source-manifest.json').toString('utf8'));files.delete('saplings-source-manifest.json');
  assert.equal(files.size,g.files.length);assert.deepEqual(manifest,g.manifest);
  for(const file of g.files){const payload=files.get(file.path);assert.ok(payload);assert.equal(payload.length,file.bytes);assert.equal(createHash('sha256').update(payload).digest('hex'),file.sha256);}
  assert.equal(createHash('sha256').update(g.archive).digest('hex'),g.sha256);
 }
});
test('fixture OTA cohorts are deterministic and respect zero and full rollout',()=>{
 const device='synthetic-device-123',key='tenant:project:test';
 assert.equal(otaCandidateSelected(key,device,0),false);assert.equal(otaCandidateSelected(key,device,100),true);assert.equal(otaCandidateSelected(key,'bad',50),false);
 const values=Array.from({length:200},(_,i)=>otaCandidateSelected(key,'synthetic-device-'+String(i).padStart(4,'0'),50));
 assert.ok(values.some(Boolean));assert.ok(values.some(v=>!v));
 assert.deepEqual(values,Array.from({length:200},(_,i)=>otaCandidateSelected(key,'synthetic-device-'+String(i).padStart(4,'0'),50)));
});
