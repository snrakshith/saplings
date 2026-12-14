import {categoryApplication} from './generator/category-templates.ts';
import {createCatalog} from './generator/catalog.ts';
import {createSourceArchive} from './source-archive.ts';
import {parseGenerationFiles} from './generation-files.ts';
import {templateRequest} from '../templates.ts';
import {HttpError} from '../../../app/errors.ts';
import {createHash} from 'node:crypto';
export function generateTemplate(id:string,input:unknown){
 const validated=templateRequest(id,input);
 const args=validated.request.arguments;
 const name=String(args.name),foundation=id==='mobile-saas'?'local':'starter';
 try{
 const plan=categoryApplication(createCatalog(),name,id,foundation);
 const files=parseGenerationFiles(plan).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 const {archive,sha256,manifest}=createSourceArchive({files});
 return {plan:{files,commands:plan.commands,notes:plan.notes},name,category:id,foundation,mode:'generated-local' as const,archive,sha256,manifest,files:files.map(f=>({path:f.path,bytes:Buffer.byteLength(f.content),sha256:createHash('sha256').update(f.content).digest('hex')})),notes:plan.notes,commands:plan.commands};
 }catch{throw new HttpError(409,'template_generation_unavailable');}
}
