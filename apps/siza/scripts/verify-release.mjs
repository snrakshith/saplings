import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const repo=path.resolve(root,'../..');
const steps=[
 ['inventory','node',['scripts/verify-inventory.mjs'],root],
 ['single UI source layout','node',['scripts/verify-ui-layout.mjs'],root],
 ['gateway unit tests','npm',['--prefix','server','test'],root],
 ['shared packages build','pnpm',['run','build'],repo],
 ['UI typecheck','npm',['--prefix','ui','run','typecheck'],root],
 ['UI build','npm',['--prefix','ui','run','build'],root],
 ['Forms build','npm',['run','build'],path.join(root,'server/domains/forma')],
 ['Forms tests','npm',['test'],path.join(root,'server/domains/forma')],
 ['Business Suite build','npm',['run','build'],path.join(root,'server/domains/business-suite/apps/api')],
 ['Business Suite tests','npm',['test'],path.join(root,'server/domains/business-suite/apps/api')],
 ['CMS build','npm',['run','build'],path.join(root,'server/domains/cms/apps/api')],
 ['CMS rules and reference lifecycle','npm',['test'],path.join(root,'server/domains/cms/apps/api')],
 ['LMS rules','node',['--test','test/learning-rules.test.mjs'],path.join(root,'server/domains/lms')],
 ['Lockfile inventory','node',['scripts/check-lockfiles.mjs'],root],
 ['Browser smoke','node',['scripts/browser-smoke.mjs'],root]
];
let failed=0;
for(const [label,command,args,cwd] of steps){
 if(!existsSync(cwd)){console.log(label+': missing directory');failed++;continue;}
 const r=spawnSync(command,args,{cwd,stdio:'inherit',env:process.env,shell:false});
 console.log(label+': '+(r.status===0?'PASS':'FAIL'));if(r.status!==0)failed++;
}
for(const variable of ['SIZA_TEST_DATABASE_URL','SIZA_TEST_BASE_URL','SIZA_TEST_ADMIN_TOKEN'])if(!process.env[variable]){console.log(variable+': required for release evidence');failed++;}
console.log(JSON.stringify({steps:steps.length,failed,releaseCertified:false,note:'This command is a technical check, not production approval.'}));
process.exitCode=failed?1:0;
