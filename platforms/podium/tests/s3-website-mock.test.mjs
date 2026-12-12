import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {S3StorageAdapter} from '@saplings/adapters/aws';
import {bindArtifactReader,bindArtifactWriter,artifactNamespace} from '../dist/server/flow/artifact-storage.js';

test('real S3 adapter through an in-memory AWS transport uses scope keys, encryption and read-back',async()=>{
 const objects=new Map(),calls=[];
 const client={async send(command){
  const i=command.input,name=command.constructor.name;calls.push({name,input:i});
  assert.equal(i.Bucket,'fixture-artifacts');
  if(name==='PutObjectCommand'){
   const version=randomUUID();objects.set(i.Key,{data:Buffer.from(i.Body),metadata:i.Metadata,version});
   return {VersionId:version};
  }
  if(name==='GetObjectCommand'){
   const entry=objects.get(i.Key);
   if(!entry){const e=new Error('not found');e.name='NoSuchKey';throw e;}
   assert.ok(!i.VersionId||i.VersionId===entry.version);
   return {VersionId:entry.version,ContentLength:entry.data.length,Metadata:entry.metadata,Body:{transformToWebStream:()=>new ReadableStream({start(controller){controller.enqueue(new Uint8Array(entry.data));controller.close();}})}};
  }
  throw Error('Unexpected mock AWS command');
 }};
 const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
 const storage=new S3StorageAdapter(client,'fixture-artifacts','fixture-kms-key');
 const writer=bindArtifactWriter(storage,scope),reader=bindArtifactReader(storage,[scope]);
 const namespace=artifactNamespace(scope),data=Buffer.from('<h1>fixture</h1>'),hash=createHash('sha256').update(data).digest('hex'),key='flow/'+randomUUID()+'/'+randomUUID()+'/'+hash+'/index.html';
 const receipt=await writer.put(namespace,key,data,{sha256:hash});
 assert.equal(receipt.key,key);assert.equal(receipt.size,data.length);
 const restored=await reader.get(namespace,key,receipt.version);
 assert.deepEqual(Buffer.from(restored.data),data);assert.equal(restored.metadata.sha256,hash);
 assert.equal(calls[0].input.ServerSideEncryption,'aws:kms');
 assert.equal(calls[0].input.SSEKMSKeyId,'fixture-kms-key');
 assert.equal(calls[0].input.Key,'tenants/'+Buffer.from(namespace).toString('base64url')+'/'+key);
 await assert.rejects(reader.get(artifactNamespace(other),key));
 await assert.rejects(writer.put(namespace,key,data,{sha256:'0'.repeat(64)}));
 assert.equal(calls.length,2);
 assert.equal('put' in reader,false);
});
