import { jsonObject, validName } from './validation.ts';
import type { Json } from './contracts.ts';
export const blockKinds = ['heading','paragraph','quote','list','image','code','divider'] as const;
export type BlockKind = (typeof blockKinds)[number];
export interface ContentBlock { kind: BlockKind; text: string; assetId?:string }
export const MAX_FORM_QUESTIONS=200;
export const MAX_FORM_ANSWER=10000;
export const questionKinds = ['text','textarea','select','radio','checkbox','rating','email','number','date'] as const;
export type QuestionKind = (typeof questionKinds)[number];
export interface FormQuestion { id?:string; label: string; kind: QuestionKind; required: boolean; options?: string[]; showWhen?: { question: number; equals: string }; purpose?: 'marketing-consent'; min?:number; max?:number; placeholder?:string;description?:string;section?:string;step?:number }
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max;
export function normalizeBlocks(value: unknown): ContentBlock[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return null;
  const result: ContentBlock[] = [];
  for (const item of value) {
    if (text(item,16000)) { result.push({ kind:'paragraph',text:item }); continue; }
    if (!jsonObject(item) || !blockKinds.some(k => k === item.kind) || !(item.kind==='divider'?item.text==='':text(item.text,16000))) return null;
    if(item.kind==='image'&&!validName(item.assetId))return null;
    result.push({kind:item.kind as BlockKind,text:item.text as string,...(item.kind==='image'?{assetId:item.assetId as string}:{})});
  }
  return result;
}
export function normalizeQuestions(value: unknown): FormQuestion[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_FORM_QUESTIONS) return null;
  const result: FormQuestion[] = [];
  for (const item of value) {
    if (text(item,500)) { result.push({label:item,kind:'text',required:true}); continue; }
    if (!jsonObject(item) || !text(item.label,500) || !questionKinds.some(k => k === item.kind) || typeof item.required !== 'boolean') return null;
    if(item.id!==undefined&&(!validName(item.id)||result.some(q=>q.id===item.id)))return null;
    const kind = item.kind as QuestionKind;
    const selectable = ['select','radio','checkbox'].includes(kind);
    const options = item.options;
    if (selectable && (!Array.isArray(options) || options.length < 1 || options.length > 100 || !options.every((x): x is string => text(x,500)) || new Set(options).size !== options.length)) return null;
    if(item.purpose!==undefined&&(item.purpose!=='marketing-consent'||!['radio','select'].includes(kind)||!Array.isArray(options)||options.length!==2||!options.includes('yes')||!options.includes('no')||typeof item.label!=='string'||!item.label.toLowerCase().includes('consent')))return null;
    if(item.description!==undefined&&(typeof item.description!=='string'||item.description.length>2000)||item.section!==undefined&&(typeof item.section!=='string'||item.section.length>100)||item.step!==undefined&&(typeof item.step!=='number'||!Number.isFinite(item.step)||item.step<=0))return null;
    if(kind==='rating'&&[item.min,item.max].some(v=>v!==undefined&&(typeof v!=='number'||!Number.isInteger(v)||v<1||v>10)))return null;
    if(item.placeholder!==undefined&&(typeof item.placeholder!=='string'||item.placeholder.length>500))return null;
    if(item.min!==undefined&&(typeof item.min!=='number'||!Number.isFinite(item.min)))return null;
    if(item.max!==undefined&&(typeof item.max!=='number'||!Number.isFinite(item.max)))return null;
    if(typeof item.min==='number'&&typeof item.max==='number'&&item.min>item.max)return null;
    const rule=item.showWhen;
    if(rule!==undefined && (!jsonObject(rule)||typeof rule.question!=='number'||!Number.isInteger(rule.question)||rule.question<0||rule.question>=result.length||typeof rule.equals!=='string'||rule.equals.length>2000||result[rule.question].kind==='checkbox'))return null;
    result.push({label:item.label,kind,required:item.required,...(typeof item.id==='string'?{id:item.id}:{}),...(typeof item.min==='number'?{min:item.min}:{}),...(typeof item.max==='number'?{max:item.max}:{}),...(typeof item.placeholder==='string'?{placeholder:item.placeholder}:{}),...(typeof item.description==='string'?{description:item.description}:{}),...(typeof item.section==='string'?{section:item.section}:{}),...(typeof item.step==='number'?{step:item.step}:{}),...(item.purpose==='marketing-consent'?{purpose:'marketing-consent' as const}:{}),...(selectable ? {options:options as string[]} : {}),...(rule===undefined?{}:{showWhen:rule as unknown as NonNullable<FormQuestion['showWhen']>})});
  }
  return result;
}
export function visibleQuestions(rows: FormQuestion[], answers: string[]): boolean[] {
 const visible:boolean[]=[];
 for(const q of rows) visible.push(!q.showWhen || (visible[q.showWhen.question]===true && answers[q.showWhen.question]===q.showWhen.equals));
 return visible;
}
export function validAnswers(questions: unknown, answers: string[]): boolean {
  const rows = normalizeQuestions(questions);
  if (!rows || rows.length !== answers.length) return false;
  const visible=visibleQuestions(rows,answers);
  return rows.every((q,i) => {
    const answer = answers[i];
    if (typeof answer !== 'string' || answer.length > MAX_FORM_ANSWER) return false;
    if (!visible[i]) return answer === '';
    if (q.kind === 'checkbox') {
      try { const values: unknown = JSON.parse(answer || '[]'); return Array.isArray(values) && (!q.required || values.length > 0) && new Set(values).size === values.length && values.every(x => typeof x === 'string' && q.options?.includes(x)); } catch { return false; }
    }
    if (!answer.trim()) return !q.required;
    if (q.kind === 'select' || q.kind === 'radio') return q.options?.includes(answer) === true;
    if (q.kind === 'rating') {const n=Number(answer);return /^\d+$/.test(answer)&&Number.isInteger(n)&&n>=(q.min??1)&&n<=(q.max??5);}
    if(q.kind==='email')return answer.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answer);
    if(q.kind==='number'){const n=Number(answer);return Number.isFinite(n)&&n>=(q.min??-Infinity)&&n<=(q.max??Infinity)&&(!q.step||Math.abs((n-(q.min??0))/q.step-Math.round((n-(q.min??0))/q.step))<1e-8);}
    if(q.kind==='date')return /^\d{4}-\d{2}-\d{2}$/.test(answer)&&Number.isFinite(Date.parse(answer))&&new Date(answer).toISOString().slice(0,10)===answer;
    return true;
  });
}
export function publicationBlocks(data: Record<string, Json>): ContentBlock[] {
  return normalizeBlocks(data.blocks) ?? (typeof data.body === 'string' ? [{kind:'paragraph',text:data.body}] : []);
}
export function staticHtml(title: string, blocks: ContentBlock[], images:Record<string,string> = {}): string {
  const escape = (v:string) => v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const body = blocks.map(b => b.kind==='image' ? (b.assetId && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(images[b.assetId]??'') ? '<figure><img alt="'+escape(b.text)+'" src="'+escape(images[b.assetId])+'"></figure>' : '<p>'+escape(b.text)+'</p>') : b.kind==='divider'?'<hr>':b.kind==='code'?'<pre><code>'+escape(b.text)+'</code></pre>':b.kind === 'list' ? '<ul>' + b.text.split('\n').filter(Boolean).map(x=>'<li>'+escape(x)+'</li>').join('')+'</ul>' : b.kind === 'heading' ? '<h2>'+escape(b.text)+'</h2>' : b.kind === 'quote' ? '<blockquote>'+escape(b.text)+'</blockquote>' : '<p>'+escape(b.text)+'</p>').join('\n');
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><main><h1>'+escape(title)+'</h1>'+body+'</main></html>';
}

/** Original Forma answer identity and hidden-answer validation adapted to native ordered storage. */
export function keyedAnswers(questions:unknown,raw:unknown):string[]|null{
 const rows=normalizeQuestions(questions);if(!rows||!rows.every(q=>q.id)||!Array.isArray(raw)||raw.length>rows.length)return null;
 const supplied=new Map<string,unknown>();for(const a of raw){if(!jsonObject(a)||typeof a.questionId!=='string'||supplied.has(a.questionId)||!rows.some(q=>q.id===a.questionId)||Object.keys(a).some(k=>!['questionId','value'].includes(k)))return null;supplied.set(a.questionId,a.value);}
 const answers:string[]=[];for(const q of rows){const present=supplied.has(q.id!),value=supplied.get(q.id!);const visible=!q.showWhen||visibleQuestions(rows.slice(0,answers.length),answers)[q.showWhen.question]&&answers[q.showWhen.question]===q.showWhen.equals;if(!visible){if(present)return null;answers.push('');continue;}if(!present){answers.push('');continue;}if(q.kind==='checkbox'){if(!Array.isArray(value)||!value.every(x=>typeof x==='string'))return null;answers.push(JSON.stringify(value));}else if(q.kind==='number'||q.kind==='rating'){if(typeof value!=='number'||!Number.isFinite(value))return null;answers.push(String(value));}else{if(typeof value!=='string')return null;answers.push(value);}}
 return validAnswers(questions,answers)?answers:null;
}
