import { existingCategories } from '../../../shared/podium.ts';
import { generationRequest, schemaForTemplate, searchTemplates } from '../../../shared/podium/templates/core.mjs';
import { HttpError } from '../../app/errors.ts';
const catalog = existingCategories.map(id => ({ id, category:true, description:id, tags:[], references:[], foundations:[id==='mobile-saas'?'local':'starter'] }));
export function listTemplates(query:unknown=''){
 if(typeof query!=='string'||query.length>200)throw new HttpError(400,'invalid_template_search');
 return searchTemplates(catalog,query).map(t=>({id:t.id,sourceCopied:true,provisioningEnabled:false,schema:schemaForTemplate(t)}));
}
export function templateRequest(id:string,input:unknown){
 const t=catalog.find(x=>x.id===id);
 if(!t)throw new HttpError(404,'template_not_found');
 try{return {mode:'validation-only',request:generationRequest(t,input),generationEnabled:false};}
 catch{throw new HttpError(400,'invalid_template_parameters');}
}
