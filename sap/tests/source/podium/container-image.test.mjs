import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createImageBuildPipeline,verifyImageReceipt,withSignedContainerImages} from '../dist/server/flow/container-image.js';
import {validateOfflineContainerfile} from '../dist/server/flow/container-build-runner.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
const request={scope,buildId:'00000000-0000-0000-0000-000000000001',repository:'owner/repo',commit:'a'.repeat(40),dockerfile:'Dockerfile',signal:new AbortController().signal};
const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pem=publicKey.export({format:'pem',type:'spki'}),hash='b'.repeat(64),destination='registry.example.org/alpha/app',image=destination+'@sha256:'+hash;
const clock=()=>1700000000000;
function fixture(){
 let pushed=0,closed=0,saved=null,observed=hash,buildCommit=request.commit;
 const host={bindings:[{scope,sourceRepository:'owner/repo',destinationRepository:destination,builderId:'builder',publicKey:pem}],async authorize(){return true;},
 async build(){return {path:'/tmp/fixture.tar',commit:buildCommit,builderId:'builder',async close(){closed++;}};},
 registry:{async digest(){return hash;},async publish(_path,repo,tag){assert.equal(repo,destination);assert.equal(tag,'build-'+request.buildId);pushed++;},async observe(){return observed;}},
 async dispatch(_i,write){await write();return 'submitted';},async sign(_i,bytes){return sign(null,bytes,privateKey).toString('base64url');},async save(_i,receipt){saved=receipt;}};
 return {host,get pushed(){return pushed;},get closed(){return closed;},get saved(){return saved;},set observed(v){observed=v;},set buildCommit(v){buildCommit=v;}};
}
test('build contract publishes exact digest, signs scoped source and persists only verified receipt',async()=>{
 const f=fixture(),publish=createImageBuildPipeline(f.host,clock);
 const receipt=await publish(request);
 assert.equal(receipt.image,image);assert.equal(f.pushed,1);assert.equal(f.closed,1);assert.deepEqual(f.saved,receipt);
 assert.equal(verifyImageReceipt(receipt,{scope,image,builderId:'builder'},pem,clock()),true);
 assert.equal(verifyImageReceipt(receipt,{scope:other,image,builderId:'builder'},pem,clock()),false);
 assert.equal(verifyImageReceipt({...receipt,repository:'owner/other'},{scope,image,builderId:'builder'},pem,clock()),false);
 assert.equal(verifyImageReceipt(receipt,{scope,image,builderId:'builder'},pem,clock()+86400001),false);
});
test('wrong checkout, tenant or remote digest cannot produce a signed receipt',async()=>{
 const f=fixture(),publish=createImageBuildPipeline(f.host,clock);
 await assert.rejects(publish({...request,scope:other}));assert.equal(f.pushed,0);
 f.buildCommit='c'.repeat(40);await assert.rejects(publish(request));assert.equal(f.pushed,0);
 f.buildCommit=request.commit;f.observed='d'.repeat(64);await assert.rejects(publish(request));assert.equal(f.saved,null);assert.equal(f.closed,2);
});
test('deployment wrapper denies unsigned and cross-tenant images',async()=>{
 const f=fixture(),receipt=await createImageBuildPipeline(f.host,clock)(request);let writes=0;
 const driver={async authorize(){return true;},async execute(){writes++;return 'submitted';},async observe(){return 'verified';}};
 const wrapped=withSignedContainerImages(driver,{async resolve(){return {receipt,publicKey:pem,builderId:'builder'};},async observe(){return hash;}},clock);
 const operation={plan:{kind:'container',name:'app',spec:{image}}},input={scope,operation,signal:request.signal,fence:'fixture'};
 assert.equal(await wrapped.execute({...input,scope:other}),'rejected-before-write');assert.equal(writes,0);
 assert.equal(await wrapped.execute(input),'submitted');assert.equal(writes,1);
});
test('strict offline Containerfile requires reviewed digest, non-root and no remote or mounted instructions',()=>{
 const base='registry.example.org/base@sha256:'+'a'.repeat(64),bases=new Set([base]),valid='FROM '+base+'\nCOPY . /app\nRUN npm run build\nUSER 1001\nCMD ["node","server.js"]';
 assert.doesNotThrow(()=>validateOfflineContainerfile(valid,bases));
 for(const bad of [valid.replace(base,'node:latest'),valid.replace('USER 1001','USER root'),valid.replace('COPY . /app','ADD https://example.org/a /app'),valid.replace('RUN npm','RUN --mount=type=secret npm'),valid.replace('COPY . /app','COPY --from=external /a /b')])assert.throws(()=>validateOfflineContainerfile(bad,bases));
});
