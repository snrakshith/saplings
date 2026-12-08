/** Explicit local acceptance command; never runs from a console request. */
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {applyGenerationPlan,categoryApplication,createCatalog,loadSnapshot} from '@saplings/mcp';

if(process.argv.slice(2).join(' ')!=='--confirm-local-build')throw Error('Run only in an isolated disposable CI/build environment with --confirm-local-build.');
const snapshot=loadSnapshot(),catalog=createCatalog(snapshot);
const snapshotDigest=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
const root=await mkdtemp(join(tmpdir(),'saplings-existing-template-'));
const outcomes=[];
try{
 for(const category of ['api-as-a-service','internal-enterprise-tools','mobile-saas']){
  const target=join(root,category);
  try{
   await applyGenerationPlan(categoryApplication(catalog,'qualification-app',category,category==='mobile-saas'?'local':'starter'),target);
   for(const args of [['install','--frozen-lockfile'],['test'],['build']]){
    const result=spawnSync('pnpm',args,{cwd:target,stdio:'inherit',timeout:600000,shell:false});
    if(result.status!==0)throw Error('Standalone '+args[0]+' failed');
   }
   outcomes.push({category,standalone:'passed',nativeDevice:'not-verified',liveProvider:'not-verified'});
  }catch{outcomes.push({category,standalone:'failed',nativeDevice:'not-verified',liveProvider:'not-verified'});}
 }
 console.log(JSON.stringify({snapshotDigest,sourceCommit:snapshot.sourceCommit??null,outcomes},null,2));
 if(outcomes.some(x=>x.standalone!=='passed'))process.exitCode=1;
}finally{await rm(root,{recursive:true,force:true});}
