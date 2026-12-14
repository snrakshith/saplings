import {z} from 'zod';
// The standalone Forms service is CommonJS; Node 22 resolves the built root SDK export.
const {previewImport}=require('@saplings/sdk/data-exchange') as {previewImport:(rows:unknown[],validate:(row:Record<string,unknown>)=>Record<string,unknown>,maxRows:number)=>{canCommit:boolean}};
const choice=z.string().trim().min(1).max(500);
export const question=z.object({id:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).refine(v=>!['__proto__','constructor','prototype'].includes(v)),type:z.enum(['text','textarea','email','number','select','radio','checkbox','rating','date']),title:z.string().trim().min(1).max(500),description:z.string().max(2000).optional(),required:z.boolean().default(false),options:z.array(choice).max(100).optional(),placeholder:z.string().max(500).optional(),min:z.number().finite().optional(),max:z.number().finite().optional(),step:z.number().positive().finite().optional(),section:z.string().max(100).optional(),visibleIf:z.object({questionId:z.string(),equals:z.union([z.string(),z.number()])}).strict().optional()}).strip();
export const settingsSchema=z.object({allowMultipleResponses:z.boolean().default(true),collectEmail:z.boolean().default(false),showProgressBar:z.boolean().default(true),accessMode:z.enum(['public','private','embed']).default('public'),consentQuestionId:z.string().max(100).nullable().optional(),opensAt:z.string().datetime({offset:true}).nullable().optional(),closesAt:z.string().datetime({offset:true}).nullable().optional()}).strip().refine(s=>!s.opensAt||!s.closesAt||Date.parse(s.opensAt)<Date.parse(s.closesAt));
export const draftSchema=z.object({title:z.string().trim().min(1).max(256),description:z.string().max(10000).optional(),questions:z.array(question).max(200),settings:settingsSchema}).strip().superRefine((v,ctx)=>{
 const seen=new Set<string>();
 for(const q of v.questions){
  if(q.type==='rating'&&(q.min!==undefined&&(!Number.isInteger(q.min)||q.min<1)||q.max!==undefined&&(!Number.isInteger(q.max)||q.max>10||q.max<1)))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Rating range must be 1–10'});
  if(seen.has(q.id)||q.visibleIf&&!seen.has(q.visibleIf.questionId)||q.min!==undefined&&q.max!==undefined&&q.min>q.max||['select','radio','checkbox'].includes(q.type)&&(!q.options?.length||new Set(q.options).size!==q.options.length))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Invalid question graph or options'});
  seen.add(q.id);
 }
 if(v.settings.consentQuestionId){const q=v.questions.find(q=>q.id===v.settings.consentQuestionId);if(!q||q.visibleIf||!q.required||!['radio','select'].includes(q.type)||q.options?.length!==2||!q.options.includes('Yes')||!q.options.includes('No'))ctx.addIssue({code:z.ZodIssueCode.custom,message:'Consent question must be unconditional, required, Yes/No'});}
 if(!v.settings.allowMultipleResponses&&v.settings.accessMode!=='private')ctx.addIssue({code:z.ZodIssueCode.custom,message:'Single response requires authenticated access'});
});
export type Draft=z.infer<typeof draftSchema>;
export function available(s:Draft['settings'],now=Date.now()){return (!s.opensAt||Date.parse(s.opensAt)<=now)&&(!s.closesAt||Date.parse(s.closesAt)>now);}
export function validateAnswers(draft:Draft,raw:unknown){
 const rows=z.array(z.object({questionId:z.string(),value:z.union([z.string().max(10000),z.number().finite(),z.array(z.string().max(500)).max(100)])}).strict()).max(200).parse(raw);
 if(!previewImport([{answers:rows}],x=>x,1).canCommit)throw Error('Invalid answers');
 const supplied=new Map(rows.map(a=>[a.questionId,a.value]));if(supplied.size!==rows.length)throw Error('Duplicate answer');
 const accepted=new Map<string,unknown>();
 for(const q of draft.questions){
  if(q.visibleIf&&accepted.get(q.visibleIf.questionId)!==q.visibleIf.equals){if(supplied.has(q.id))throw Error('Hidden answer');continue;}
  const v=supplied.get(q.id);
  if(v===undefined||v===''||Array.isArray(v)&&!v.length){if(q.required)throw Error('Required answer');continue;}
  if(['number','rating'].includes(q.type)){if(typeof v!=='number'||v<(q.min??(q.type==='rating'?1:-Infinity))||v>(q.max??(q.type==='rating'?5:Infinity))||q.type==='rating'&&!Number.isInteger(v))throw Error('Invalid number');}
  else if(q.type==='checkbox'){if(!Array.isArray(v)||new Set(v).size!==v.length||v.some(x=>!q.options?.includes(x)))throw Error('Invalid options');}
  else {if(typeof v!=='string')throw Error('Invalid text');if(['select','radio'].includes(q.type)&&!q.options?.includes(v))throw Error('Invalid choice');if(q.type==='email')z.string().email().parse(v);if(q.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v))throw Error('Invalid date');}
  accepted.set(q.id,v);
 }
 if(rows.some(a=>!draft.questions.some(q=>q.id===a.questionId)))throw Error('Unknown answer');
 return rows.filter(a=>accepted.has(a.questionId));
}
