import {readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {HttpError} from '../../../app/errors.ts';
import {generateTemplate} from './generate.ts';
import {existingCategories} from '../../../../shared/podium.ts';
type Category={id:string;layout:'api'|'web'|'mobile';files:string[]};
type Manifest={schemaVersion:number;shared:Record<'common'|'api'|'web'|'mobile',string[]>;categories:Category[]};
const root=new URL('../../../../templates/',import.meta.url);
const safe=(path:string)=>typeof path==='string'&&path.length<=240&&path.split('/').every(x=>/^[A-Za-z0-9_.-]{1,100}$/.test(x)&&x!=='.'&&x!=='..');
const sha=(data:Buffer)=>createHash('sha256').update(data).digest('hex');
export function templatePreflight(id:string){
 if(!existingCategories.some(x=>x===id))throw new HttpError(404,'template_not_found');
 let manifest:Manifest;
 try{manifest=JSON.parse(readFileSync(new URL('manifest.json',root),'utf8')) as Manifest;}catch{throw new HttpError(503,'template_manifest_unavailable');}
 const category=manifest.categories?.find(c=>c.id===id);
 if(manifest.schemaVersion!==2||!category||!['api','web','mobile'].includes(category.layout))throw new HttpError(503,'template_manifest_invalid');
 const shared=[...(manifest.shared?.common??[]),...(manifest.shared?.[category.layout]??[])];
 if(!Array.isArray(category.files)||!category.files.length||!shared.length||![...shared,...category.files].every(safe))throw new HttpError(503,'template_manifest_invalid');
 const foundation=id==='mobile-saas'?'local':'starter';
 const starter=foundation==='starter'?JSON.parse(readFileSync(new URL('starter-assets.json',root),'utf8')) as {files:string[]}:null;
 if(starter&&(!Array.isArray(starter.files)||starter.files.length>160||!starter.files.every(safe)))throw new HttpError(503,'template_manifest_invalid');
 const required=[...shared.map(p=>'_shared/'+p),...category.files.map(p=>id+'/'+p),...(starter?[...starter.files.map(p=>'starter/'+p),'_foundation/tsconfig.base.json','_foundation/scripts/check-starter-helm.sh','_foundation/.github/workflows/devsecops.yml','_foundation/tests/starter-category-runtime.test.mjs','_foundation/tests/starter-sandbox-machine.test.mjs']:[])];
 if(required.length>256||new Set(required).size!==required.length)throw new HttpError(503,'template_manifest_invalid');
 const files:{path:string;sha256:string;bytes:number}[]=[],missing:string[]=[];
 for(const path of required.sort()){
  try{
   const url=new URL(path,root),stat=lstatSync(url);
   if(!stat.isFile()||stat.size>1024*1024)throw Error('Invalid asset');
   const bytes=readFileSync(url);
   files.push({path,sha256:sha(bytes),bytes:bytes.length});
  }catch{missing.push(path);}
 }
 let generatorReady=false;const blockers:string[]=[];let generatedPackages:{path:string;name:string;hasBuild:boolean;dependencies:number}[]=[];
 if(missing.length)blockers.push('Required source assets missing or unreadable');
 else try{const generated=generateTemplate(id,{name:'preflight-app',foundation});generatedPackages=generated.plan.files.filter(f=>f.path==='package.json'||f.path.endsWith('/package.json')).map(f=>{const p=JSON.parse(f.content);if(typeof p.name!=='string'||!p.name.trim()||p.scripts!==undefined&&(typeof p.scripts!=='object'||p.scripts===null||Array.isArray(p.scripts)))throw Error('invalid generated package');return {path:f.path,name:p.name,hasBuild:typeof p.scripts?.build==='string',dependencies:Object.keys(p.dependencies??{}).length+Object.keys(p.devDependencies??{}).length};});generatorReady=true;}catch{blockers.push('Original generator could not materialize bounded archive');}
 return {id,foundation,mode:'source-preflight',required:required.length,available:files.length,missing,files,sourceDigest:sha(Buffer.from(JSON.stringify(files))),generatorReady,blockers,generatedPackages,dependencyInstallVerified:false,buildVerified:false};
}
