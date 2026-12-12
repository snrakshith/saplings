import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {artifactNamespace,bindArtifactReader,bindArtifactWriter} from '../dist/server/flow/artifact-storage.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
const data=Buffer.from('fixture'),hash=createHash('sha256').update(data).digest('hex'),key='flow/'+randomUUID()+'/'+randomUUID()+'/'+hash+'/index.html';
test('artifact binding guards scope, paths, bytes and read-only origin capability',async()=>{
 let calls=0;const adapter={async get(){calls++;return {data,version:'v1',metadata:{sha256:hash}};},async put(namespace,key,bytes){calls++;return {key,version:'v1',size:bytes.length};}};
 const writer=bindArtifactWriter(adapter,scope),reader=bindArtifactReader(adapter,[scope]);
 assert.equal('put' in reader,false);
 await assert.rejects(writer.put(artifactNamespace(other),key,data,{sha256:hash}));
 await assert.rejects(reader.get(artifactNamespace(other),key));
 await assert.rejects(writer.put(artifactNamespace(scope),key,data,{sha256:'a'.repeat(64)}));
 await assert.rejects(reader.get(artifactNamespace(scope),key.replace('index.html','../credentials.json')));
 assert.equal(calls,0);
 assert.equal((await writer.put(artifactNamespace(scope),key,data,{sha256:hash})).size,data.length);
 assert.deepEqual((await reader.get(artifactNamespace(scope),key)).data,data);
 assert.equal(calls,2);
});
