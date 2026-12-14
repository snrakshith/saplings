import {validateContent,validateSeo} from './cms/content-rules.mjs';
import {jsonObject,validName} from '../../../shared/validation.ts';
import type {JsonObject} from '../../../shared/contracts.ts';
import {normalizeQuestions} from '../../../shared/content.ts';
import type {FeatureId} from '../../../shared/siza.ts';
import {HttpError} from '../../app/errors.ts';
const primitive=['text','richtext','number','boolean','date'];
export function validFields(value:unknown,depth=0):boolean{
 if(depth>3||!jsonObject(value)||Object.keys(value).length>50)return false;
 return Object.entries(value).every(([key,f])=>/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(key)&&jsonObject(f)&&typeof f.type==='string'&&
 (primitive.includes(f.type)||f.type==='relation'&&validName(f.targetModel)||f.type==='media'||f.type==='component'&&validFields(f.fields,depth+1))&&(f.required===undefined||typeof f.required==='boolean')&&
 (f.maxLength===undefined||typeof f.maxLength==='number'&&Number.isInteger(f.maxLength)&&f.maxLength>0&&f.maxLength<=50000)&&
 [f.min,f.max].every(v=>v===undefined||typeof v==='number'&&Number.isFinite(v))&&
 !(typeof f.min==='number'&&typeof f.max==='number'&&f.min>f.max));
}
export function validateCoreContent(feature:FeatureId,data:JsonObject){
 try{
 if(feature==='cms'||feature==='content-studio'){
 if(data.model!==undefined&&!validName(data.model))throw Error('Invalid model');
 if(data.translationKey!==undefined&&!validName(data.translationKey))throw Error('Invalid translation key');
 if(data.seo!==undefined)validateSeo(data.seo);
 if(data.locale!==undefined&&(typeof data.locale!=='string'||!/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(data.locale)))throw Error('Invalid locale');
 if(data.fields!==undefined||data.values!==undefined){
 if(!validFields(data.fields)||!jsonObject(data.values))throw Error('Invalid content model');
 validateContent(data.fields as JsonObject,data.values);
 }
 }
 if(feature==='forma'){
 const questions=Array.isArray(data.questions)&&!data.questions.length?[]:normalizeQuestions(data.questions);if(!questions)throw Error('Invalid questions');
 if(data.accessMode!==undefined&&(!['public','private','embed'].includes(String(data.accessMode))||((data.accessMode==='private')!==(data.public!==true))))throw Error('Invalid access');
 if(data.collectEmail!==undefined&&typeof data.collectEmail!=='boolean')throw Error('Invalid email setting');
 if(data.collectEmail===true&&!questions.some(q=>q.kind==='email'&&q.required&&!q.showWhen))throw Error('Required email question missing');
 if(data.consentQuestion!==undefined){
 const i=data.consentQuestion;if(typeof i!=='number'||!Number.isInteger(i)||i<0||i>=questions.length)throw Error('Invalid consent index');
 const q=questions[i];if(!q.required||q.showWhen||!['select','radio'].includes(q.kind)||q.options?.length!==2||!q.options.some(v=>v.toLowerCase()==='yes')||!q.options.some(v=>v.toLowerCase()==='no'))throw Error('Invalid consent question');
 }
 if(data.singleResponse===true&&data.public===true)throw Error('Private single response required');
 }
 }catch{throw new HttpError(400,'invalid_core_content');}
}

export type ContentReference={kind:'relation'|'media';id:string;targetModel?:string};
export function contentReferences(data:JsonObject):ContentReference[]{
 const result:ContentReference[]=[];
 function collect(fields:unknown,values:unknown){
 if(!jsonObject(fields)||!jsonObject(values))return;
 for(const [key,f] of Object.entries(fields)){if(!jsonObject(f))continue;const value=values[key];if(f.type==='component')collect(f.fields,value);else if((f.type==='relation'||f.type==='media')&&typeof value==='string'&&value)result.push({kind:f.type,id:value.toLowerCase(),...(typeof f.targetModel==='string'?{targetModel:f.targetModel}:{})});}
 }
 collect(data.fields,data.values);return result;
}
