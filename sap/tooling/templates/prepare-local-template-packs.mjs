import {readFileSync,readdirSync,mkdirSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {generateTemplate} from '../../server/modules/podium/templates/generate.ts';
import {existingCategories} from '../../shared/podium.ts';
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2]??'');
if(!process.argv[2]||!out.startsWith('/tmp/')&&!out.startsWith('/home/runner/work/_temp/'))throw Error('Use a disposable runner temp directory');
mkdirSync(out,{recursive:true});
const manifests=new Map();
for(const dir of readdirSync(join(root,'packages'))){
 const path=join(root,'packages',dir),file=join(path,'package.json');if(!existsSync(file))continue;
 const pkg=JSON.parse(readFileSync(file,'utf8'));if(typeof pkg.name==='string'&&pkg.name.startsWith('@saplings/'))manifests.set(pkg.name,{pkg,path,dir});
}
const needed=new Set(),visiting=new Set(),order=[],cycles=new Set();
function visit(name,expected){
 const row=manifests.get(name);
 if(!row||row.pkg.private)throw Error('Local package unavailable: '+name);
 if(expected&&/^\d+\.\d+\.\d+$/.test(expected)&&row.pkg.version!==expected)throw Error('Local package version mismatch: '+name+' expected '+expected+' actual '+row.pkg.version);
 if(needed.has(name))return;
 if(visiting.has(name)){cycles.add(name);return;}
 visiting.add(name);
 for(const [dep,version] of Object.entries({...row.pkg.dependencies,...row.pkg.optionalDependencies,...row.pkg.peerDependencies}))if(dep.startsWith('@saplings/'))visit(dep,version);
 visiting.delete(name);needed.add(name);order.push(row);
}
for(const category of existingCategories){
 const generated=generateTemplate(category,{name:'qualification-app',foundation:category==='mobile-saas'?'local':'starter'});
 for(const f of generated.plan.files.filter(x=>x.path==='package.json'||x.path.endsWith('/package.json'))){
  const pkg=JSON.parse(f.content);
  for(const [name,version] of Object.entries({...pkg.dependencies,...pkg.devDependencies,...pkg.peerDependencies}))if(name.startsWith('@saplings/'))visit(name,version);
 }
}
function run(args,cwd=root){const r=spawnSync('pnpm',args,{cwd,stdio:'inherit',timeout:600000,env:{...process.env,npm_config_ignore_scripts:'true'}});if(r.error||r.status!==0)throw Error('Local pack stage failed: '+args.join(' '));}
run(['install','--frozen-lockfile','--ignore-scripts']);
const packs={};
if(cycles.size){console.log('Workspace dependency cycle: '+[...cycles].sort().join(', ')+'; using repository foundation build sequence');run(['run','build:foundation']);}
for(const {pkg,path,dir} of order){
 if(dir==='infra')run(['run','build:infra']);
 else if(pkg.scripts?.build)run(['run','build'],path);
 else if(existsSync(join(path,'tsconfig.json')))run(['exec','tsc','-p',join(path,'tsconfig.json')]);
 else throw Error('No build contract for '+pkg.name);
 const before=new Set(readdirSync(out));run(['pack','--pack-destination',out],path);
 const files=readdirSync(out).filter(x=>!before.has(x)&&x.endsWith('.tgz'));
 if(files.length!==1)throw Error('Ambiguous local package archive for '+pkg.name);
 const artifact=join(out,files[0]);packs[pkg.name]={path:artifact,version:pkg.version,sha256:createHash('sha256').update(readFileSync(artifact)).digest('hex')};
}
writeFileSync(join(out,'packs.json'),JSON.stringify(packs,null,2)+'\n');
console.log('Prepared '+Object.keys(packs).length+' source-built package archives; no package published');
