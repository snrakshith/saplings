import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createImageBuildPipeline} from '../dist/server/flow/container-image.js';
import {SqliteContainerImageJournal,journaledImageBuildHost} from '../dist/server/flow/container-image-journal.js';
const scope={projectId:'alpha',tenantId:'one',environment:'staging'},other={...scope,tenantId:'two'};
const request={scope,buildId:'00000000-0000-0000-0000-000000000001',repository:'owner/repo',commit:'a'.repeat(40),dockerfile:'Dockerfile',signal:new AbortController().signal};
const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pem=publicKey.export({format:'pem',type:'spki'}),digest='b'.repeat(64),destination='registry.example.org/team/app',image=destination+'@sha256:'+digest;
const now=()=>1700000000000;
function fixture(db){
 db.exec("CREATE TABLE tenants(project_id TEXT,id TEXT,PRIMARY KEY(project_id,id)); INSERT INTO tenants VALUES('alpha','one'),('alpha','two');");
 let pushes=0,fail=false;
 const host={bindings:[{scope,sourceRepository:'owner/repo',destinationRepository:destination,builderId:'builder',publicKey:pem}],async authorize(){return true;},
 async build(){return {path:'/fixture.tar',commit:request.commit,builderId:'builder',async close(){}};},
 registry:{async digest(){return digest;},async publish(){pushes++;if(fail)throw Error('ambiguous provider response');},async observe(){return digest;}},
 async sign(_i,bytes){return sign(null,bytes,privateKey).toString('base64url');}};
 return {host,get pushes(){return pushes;},set fail(v){fail=v;}};
}
test('verified receipt survives restart, scope isolation and duplicate publication',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'container-journal-')),path=join(dir,'db.sqlite');
 let db=new DatabaseSync(path);
 try{
  const f=fixture(db),journal=new SqliteContainerImageJournal(db),composition=journaledImageBuildHost(f.host,journal,now);
  const receipt=await createImageBuildPipeline(composition.host,now)(request);
  assert.equal(journal.state(scope,request.buildId),'verified');assert.equal(f.pushes,1);
  db.close();db=new DatabaseSync(path);
  const reopened=new SqliteContainerImageJournal(db),again=journaledImageBuildHost(f.host,reopened,now);
  assert.deepEqual((await again.images.resolve(scope,image)).receipt,receipt);
  assert.equal(await again.images.resolve(other,image),null);
  await assert.rejects(createImageBuildPipeline(again.host,now)(request));assert.equal(f.pushes,1);
  assert.throws(()=>db.prepare("UPDATE podium_container_publications SET image='other'").run(),/immutable/);
 }finally{db.close();await rm(dir,{recursive:true,force:true});}
});
test('ambiguous writes are held; claimed operations cannot be replayed by another journal instance',async()=>{
 const db=new DatabaseSync(':memory:');try{
  const f=fixture(db);f.fail=true;
  const j=new SqliteContainerImageJournal(db),c=journaledImageBuildHost(f.host,j,now);
  await assert.rejects(createImageBuildPipeline(c.host,now)(request));
  assert.equal(j.state(scope,request.buildId),'unknown');assert.equal(j.resolve(scope,image),null);
  f.fail=false;await assert.rejects(createImageBuildPipeline(c.host,now)(request));assert.equal(f.pushes,1);
  const second={...request,buildId:'00000000-0000-0000-0000-000000000002'},p={image,builderId:'builder'};
  assert.equal(j.claim(second,p),true);
  assert.equal(new SqliteContainerImageJournal(db).claim(second,p),false);
  assert.equal(j.settle(second,{...p,image:destination+'@sha256:'+'c'.repeat(64)},'submitted'),false);
  assert.equal(j.state(scope,second.buildId),'claimed');
 }finally{db.close();}
});
