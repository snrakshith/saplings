import {readFileSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {HttpError} from '../../../app/errors.ts';
import {existingCategories} from '../../../../shared/podium.ts';
type Category={id:string;layout:'api'|'web'|'mobile';files:string[]};
type Manifest={schemaVersion:number;shared:Record<'common'|'api'|'web'|'mobile',string[]>;categories:Category[]};
const root=new URL('../../../../templates/',import.meta.url);
const safe=(path:string)=>typeof path==='string'&&path.length<=240&&path.split('/').every(x=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$/.test(x));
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
 const required=[...shared.map(p=>'_shared/'+p),...category.files.map(p=>id+'/'+p),...(foundation==='starter'?['starter/backend/package.json','starter/frontend/package.json']:[])];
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
 return {id,foundation,mode:'source-preflight',required:required.length,available:files.length,missing,files,sourceDigest:sha(Buffer.from(JSON.stringify(files))),generatorReady:false,blockers:[...(missing.length?['Required source assets missing or unreadable']:[]),'Original MCP generator catalog and dependency snapshot not integrated',...(foundation==='starter'?['Original starter runtime acceptance fixture not integrated']:[])]};
}
