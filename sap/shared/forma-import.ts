import type {JsonObject} from './contracts.ts';
import {jsonObject,validName} from './validation.ts';
import {normalizeQuestions,validAnswers,keyedAnswers} from './content.ts';
import type {FormQuestion} from './content.ts';
/** Translate the original Forma draft contract to the unified persisted question model. No remote import or side effect. */
export function originalFormaDraft(raw:unknown):{name:string;data:JsonObject}|null{
 if(!jsonObject(raw)||typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>120||!Array.isArray(raw.questions)||!raw.questions.length||raw.questions.length>200||!jsonObject(raw.settings))return null;
 const settings=raw.settings;
 if(!['public','private','embed'].includes(String(settings.accessMode??'public'))||['collectEmail','allowMultipleResponses','showProgressBar'].some(k=>settings[k]!==undefined&&typeof settings[k]!=='boolean')||settings.allowMultipleResponses===false&&settings.accessMode!=='private')return null;
 const rows:FormQuestion[]=[],ids:string[]=[];
 for(const q of raw.questions){
 if(!jsonObject(q)||!validName(q.id)||ids.includes(q.id)||typeof q.title!=='string'||typeof q.type!=='string'||q.required!==undefined&&typeof q.required!=='boolean')return null;
 let showWhen:FormQuestion['showWhen'];
 if(q.visibleIf!==undefined){if(!jsonObject(q.visibleIf)||typeof q.visibleIf.questionId!=='string'||!ids.includes(q.visibleIf.questionId)||!['string','number'].includes(typeof q.visibleIf.equals))return null;showWhen={question:ids.indexOf(q.visibleIf.questionId),equals:String(q.visibleIf.equals)};}
 const row={id:q.id,label:q.title,kind:q.type,required:q.required??false,...(q.options!==undefined?{options:q.options}:{}),...(q.description!==undefined?{description:q.description}:{}),...(q.section!==undefined?{section:q.section}:{}),...(q.placeholder!==undefined?{placeholder:q.placeholder}:{}),...(q.min!==undefined?{min:q.min}:{}),...(q.max!==undefined?{max:q.max}:{}),...(q.step!==undefined?{step:q.step}:{}),...(showWhen?{showWhen}:{})};
 ids.push(q.id);rows.push(row as FormQuestion);
 }
 const questions=normalizeQuestions(rows);if(!questions)return null;
 const consent=settings.consentQuestionId==null?undefined:ids.indexOf(String(settings.consentQuestionId));
 if(consent!==undefined){const q=questions[consent];if(!q||q.showWhen||!q.required||!['radio','select'].includes(q.kind)||q.options?.length!==2||!q.options.some(x=>x.toLowerCase()==='yes')||!q.options.some(x=>x.toLowerCase()==='no'))return null;}
 if(settings.collectEmail===true&&!questions.some(q=>q.kind==='email'&&q.required&&!q.showWhen))return null;
 const data:JsonObject={questions:questions as unknown as JsonObject['questions'],public:settings.accessMode!=='private',accessMode:String(settings.accessMode??'public'),singleResponse:settings.allowMultipleResponses===false,collectEmail:settings.collectEmail===true,showProgressBar:settings.showProgressBar!==false,...(consent!==undefined?{consentQuestion:consent}:{})};
 if(raw.description!==undefined&&(typeof raw.description!=='string'||raw.description.length>10000))return null;
 if(typeof raw.description==='string')data.description=raw.description;
 for(const key of ['opensAt','closesAt'] as const){const value=settings[key];if(value!==undefined&&value!==null){if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))return null;data[key]=value;}}
 if(typeof data.opensAt==='string'&&typeof data.closesAt==='string'&&Date.parse(data.opensAt)>=Date.parse(data.closesAt))return null;
 return {name:raw.title.trim(),data};
}
export function originalFormaAnswers(raw:unknown,answers:unknown){const draft=originalFormaDraft(raw);if(!draft)return null;const result=keyedAnswers(draft.data.questions,answers);return result&&validAnswers(draft.data.questions,result)?result:null;}
