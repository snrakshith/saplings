import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,relative,isAbsolute} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {generateTemplate} from '../server/modules/podium/templates/generate.ts';
import {existingCategories} from '../shared/podium.ts';
const category=process.argv[2];
if(!existingCategories.includes(category))throw Error('Select one supported generated category');
const dir=mkdtempSync(resolve(tmpdir(),'sap-generated-'));
const result={category,archiveSha256:null,sourceVerified:false,install:'pending',test:'pending',build:'pending',providerVerified:false};
function run(stage,args,timeout){
 const r=spawnSync('pnpm',args,{cwd:dir,stdio:'inherit',timeout,env:{PATH:process.env.PATH,HOME:dir,CI:'true',npm_config_registry:'https://registry.npmjs.org/',npm_config_ignore_scripts:'true'}});
 result[stage]=r.status===0&&!r.error?'passed':'failed';
 if(result[stage]!=='passed')throw Error('Generated '+stage+' failed: '+(r.error?.message??r.status));
}
try{
 const generated=generateTemplate(category,{name:'qualification-app',foundation:category==='mobile-saas'?'local':'starter'});
 result.archiveSha256=generated.sha256;
 if(createHash('sha256').update(generated.archive).digest('hex')!==generated.sha256)throw Error('Archive integrity failure');
 for(const f of generated.plan.files){
  const path=resolve(dir,f.path),rel=relative(dir,path);
  if(!rel||rel.startsWith('..')||isAbsolute(rel)||existsSync(path))throw Error('Invalid generated path');
  mkdirSync(dirname(path),{recursive:true});writeFileSync(path,f.content,{flag:'wx'});
  const expected=generated.files.find(x=>x.path===f.path);
  if(!expected||createHash('sha256').update(readFileSync(path)).digest('hex')!==expected.sha256)throw Error('Generated file digest mismatch');
 }
 result.sourceVerified=true;
 // Fresh public dependency resolution. No credentials, private registry or lifecycle install scripts.
 run('install',['install','--ignore-scripts','--no-frozen-lockfile'],480000);
 run('test',['test'],240000);run('build',['build'],240000);
}catch(error){console.error(error instanceof Error?error.message:String(error));process.exitCode=1;}
finally{console.log('SAP_GENERATED_QUALIFICATION '+JSON.stringify(result));rmSync(dir,{recursive:true,force:true});}
