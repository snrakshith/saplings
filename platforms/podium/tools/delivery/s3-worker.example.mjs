/** Reviewed standalone website worker host; no automatic production startup. */
import {DatabaseSync} from 'node:sqlite';
import {isAbsolute} from 'node:path';
import {readFileSync,statSync} from 'node:fs';
import {S3Client} from '@aws-sdk/client-s3';
import {S3StorageAdapter} from '@saplings/adapters/aws';
import {WebsiteStore} from '../../dist/server/flow/website-store.js';
import {RuntimeOperationStore} from '../../dist/server/delivery/runtime-store.js';
import {createGithubWebsiteRunner} from '../../dist/server/flow/github-website-runner.js';
import {artifactNamespace,bindArtifactWriter} from '../../dist/server/flow/artifact-storage.js';
export function createDeliveryWorker(){
 const file=process.env.SAPLINGS_DELIVERY_SQLITE_FILE??'',keyFile=process.env.SAPLINGS_GITHUB_APP_KEY_FILE??'',region=process.env.AWS_REGION??'',bucket=process.env.SAPLINGS_DELIVERY_ARTIFACT_BUCKET??'';
 if(!isAbsolute(file)||!isAbsolute(keyFile)||!statSync(file).isFile()||!statSync(keyFile).isFile()||statSync(keyFile).size>16384||(statSync(keyFile).mode&0o077)!==0||!/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)||!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket))throw Error('Reviewed database, private key file, region and bucket required.');
 const bindings=JSON.parse(process.env.SAPLINGS_WEBSITE_SOURCE_BINDINGS??'[]');
 if(!Array.isArray(bindings)||!bindings.length||bindings.length>100)throw Error('Explicit website source bindings required.');
 const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
 const store=new WebsiteStore(db),runtime=new RuntimeOperationStore(db),s3=new S3Client({region,maxAttempts:2});
 const scopes=new Map(bindings.map(b=>[artifactNamespace(b.scope),b]));
 const authorize=async({scope,release,signal})=>{
  const b=scopes.get(artifactNamespace(scope));
  if(!b||signal.aborted||release.plan.repository!==b.repository)return false;
  try{const current=store.getRelease(scope,release.id);return current.status==='running'&&current.approvedBy!==null&&current.requestedBy!==current.approvedBy&&current.plan.commit===release.plan.commit;}catch{return false;}
 };
 const runner=createGithubWebsiteRunner({appId:process.env.SAPLINGS_GITHUB_APP_ID??'',privateKey:readFileSync(keyFile,'utf8'),bindings,binary:process.env.SAPLINGS_PODMAN_BINARY??'',image:process.env.SAPLINGS_WEBSITE_BUILD_IMAGE??'',authorize});
 const storage=new S3StorageAdapter(s3,bucket,process.env.SAPLINGS_DELIVERY_KMS_KEY_ID||undefined);
 return {workerId:'website-host',runtime,bindings:[],websites:{store,bindings:bindings.map(b=>({scope:b.scope,runner,storage:bindArtifactWriter(storage,b.scope)}))},close(){s3.destroy();db.close();}};
}
