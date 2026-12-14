import {normalizeCourseData} from './learning.ts';
import { normalizeBlocks, normalizeQuestions } from './content.ts';
import { jsonObject, validName } from './validation.ts';
import { environments } from './contracts.ts';
import type { JsonObject } from './contracts.ts';

export const features = [
  { id: 'flags', name: 'Dynamic configuration', label: 'Flag', initial: 'disabled', states: ['disabled', 'enabled'], example: { description: 'Enable search' } },
  { id: 'cms', name: 'CMS editor', label: 'Document', initial: 'draft', states: ['draft', 'published', 'archived'], example: { body: 'Document text' } },
  { id: 'forma', name: 'Forma', label: 'Form', initial: 'draft', states: ['draft', 'published', 'closed', 'archived'], example: { questions: ['Feedback'] } },
  { id: 'lms', name: 'LMS', label: 'Course', initial: 'draft', states: ['draft', 'published', 'archived'], example: { lessons: ['Introduction'] } },
  { id: 'task-master', name: 'TaskMaster', label: 'Task', initial: 'todo', states: ['todo', 'doing', 'done'], example: { description: 'Review requirements' } },
  { id: 'vaulta', name: 'Vaulta', label: 'Text file', initial: 'active', states: ['active', 'trashed'], example: { content: 'File contents' } },
  { id: 'content-studio', name: 'Content Studio', label: 'Article', initial: 'draft', states: ['draft', 'review', 'published', 'archived'], example: { body: 'Article text' } },
  { id: 'web-builder', name: 'Web Builder', label: 'Page', initial: 'draft', states: ['draft', 'published', 'archived'], example: { blocks: ['Heading', 'Paragraph'] } },
  { id: 'business-suite', name: 'Business Suite', label: 'CRM lead', initial: 'new', states: ['new', 'qualified', 'won', 'lost'], example: { contact: 'Example contact' } },
] as const;
export type FeatureId = (typeof features)[number]['id'];
export interface SizaRecord { id: string; feature: FeatureId; name: string; data: JsonObject; state: string; revision: number; updatedAt: string; updatedBy: string }
export const findFeature = (id: unknown) => features.find((f) => f.id === id);
const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 16000;
const strings = (value: unknown) => Array.isArray(value) && value.length > 0 && value.length <= 50 && value.every(text);
export interface FlagRule { attribute: string; operator: 'eq' | 'neq' | 'in'; values: string[]; enabled: boolean }
export function flagRules(value: unknown): FlagRule[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const rows: FlagRule[] = [];
  for(const rule of value) {
    if(!jsonObject(rule)||!validName(rule.attribute)||!['eq','neq','in'].includes(String(rule.operator))||!Array.isArray(rule.values)||rule.values.length<1||rule.values.length>50||!rule.values.every(x=>typeof x==='string'&&x.length<=200)||typeof rule.enabled!=='boolean'||(rule.operator!=='in'&&rule.values.length!==1)) return null;
    rows.push({attribute:rule.attribute,operator:rule.operator as FlagRule['operator'],values:rule.values as string[],enabled:rule.enabled});
  }
  return rows;
}
export function flagAttributes(value:unknown): Record<string,string> | null {
  if(!jsonObject(value)||Object.keys(value).length>50||Object.entries(value).some(([k,v])=>!validName(k)||typeof v!=='string'||v.length>200))return null;
  return value as Record<string,string>;
}
export interface FlagSegment { mode: 'all'|'any'; conditions: Omit<FlagRule,'enabled'>[]; enabled:boolean }
export function flagSegments(value:unknown):FlagSegment[]|null {
 if(!Array.isArray(value)||value.length>20)return null;
 const result:FlagSegment[]=[];
 for(const segment of value){
  if(!jsonObject(segment)||(segment.mode!=='all'&&segment.mode!=='any')||typeof segment.enabled!=='boolean'||!Array.isArray(segment.conditions)||!segment.conditions.length||segment.conditions.length>20)return null;
  if(!segment.conditions.every(c=>jsonObject(c)))return null;
  const conditions=flagRules(segment.conditions.map(c=>({...c as JsonObject,enabled:true})));
  if(!conditions)return null;
  result.push({mode:segment.mode,enabled:segment.enabled,conditions:conditions.map(({attribute,operator,values})=>({attribute,operator,values}))});
 }
 return result;
}
export function flagLifecycle(data:JsonObject):boolean {
  if(data.associationOnly!==undefined&&typeof data.associationOnly!=='boolean')return false;
  if(data.expiresAt!==undefined&&data.expiresAt!==null&&(typeof data.expiresAt!=='number'||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<0||data.expiresAt>8640000000000000))return false;
  if(data.poc!==undefined){
    if(!jsonObject(data.poc)||Object.keys(data.poc).some(k=>!['name','escalationMail','oncallId'].includes(k)))return false;
    for(const [key,value] of Object.entries(data.poc)){
      if(typeof value!=='string'||value.length>200)return false;
      if(key==='escalationMail'&&value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return false;
    }
  }
  return true;
}
export function featureInput(feature: FeatureId, value: unknown): { name: string; data: JsonObject } | null {
  if (!jsonObject(value) || !(feature==='forma'?typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=256:validName(value.name)) || !jsonObject(value.data)) return null;
  const d = feature==='lms'?normalizeCourseData(value.data):value.data;
  if(!d)return null;
  if(d.approvalRequired!==undefined&&typeof d.approvalRequired!=='boolean')return null;
  const valid = feature === 'flags' ? flagLifecycle(d) && text(d.description) && (d.requireRegisteredAccount===undefined||typeof d.requireRegisteredAccount==='boolean') && (d.projectId===undefined||validName(d.projectId)) && (d.environment===undefined||environments.some(x=>x===d.environment)) && (d.segments===undefined||flagSegments(d.segments)!==null) && (d.rules === undefined || flagRules(d.rules) !== null) && (d.rolloutPercent === undefined || (typeof d.rolloutPercent === 'number' && Number.isInteger(d.rolloutPercent) && d.rolloutPercent >= 0 && d.rolloutPercent <= 100)) && [d.enabledAccounts, d.disabledAccounts].every((x) => x === undefined || (Array.isArray(x) && x.length <= 200 && x.every(validName))) :
    feature === 'task-master' ? text(d.description) && (d.projectId===undefined||validName(d.projectId)) && (d.category===undefined||validName(d.category)) && (d.reminders===undefined||Array.isArray(d.reminders)&&d.reminders.length<=20&&d.reminders.every(x=>typeof x==='string'&&Number.isFinite(Date.parse(x)))) && (d.assigneeId === undefined || validName(d.assigneeId)) && (d.priority === undefined || ['low', 'normal', 'high', 'urgent'].includes(String(d.priority))) && (d.dueAt === undefined || (typeof d.dueAt === 'string' && Number.isFinite(Date.parse(d.dueAt)))) :
    feature === 'cms' || feature === 'content-studio' ? (d.blocks === undefined ? text(d.body) : !!normalizeBlocks(d.blocks)) && (d.public === undefined || typeof d.public === 'boolean') :
    feature === 'forma' ? (Array.isArray(d.questions)&&!d.questions.length||!!normalizeQuestions(d.questions)) && (d.public === undefined || typeof d.public === 'boolean') && [d.opensAt,d.closesAt].every(x=>x===undefined||(typeof x==='string'&&Number.isFinite(Date.parse(x)))) && (typeof d.opensAt!=='string'||typeof d.closesAt!=='string'||Date.parse(d.opensAt)<Date.parse(d.closesAt)) && (d.singleResponse===undefined||typeof d.singleResponse==='boolean') && !(d.singleResponse===true&&d.public===true) :
    feature === 'lms' ? (d.chapters!==undefined||strings(d.lessons)) && (d.sections===undefined || (Array.isArray(d.sections) && d.sections.length>0 && d.sections.length<=50 && d.sections.every((section,i)=>jsonObject(section)&&text(section.title)&&typeof section.start==='number'&&Number.isInteger(section.start)&&section.start>=0&&section.start<(d.lessons as unknown[]).length&&(i===0?section.start===0:(d.sections as JsonObject[])[i-1].start!==undefined&&Number((d.sections as JsonObject[])[i-1].start)<section.start)))) :
    feature === 'vaulta' ? text(d.content) :
    feature === 'web-builder' ? !!normalizeBlocks(d.blocks) && (d.public === undefined || typeof d.public === 'boolean') : text(d.contact);
  return valid ? { name: String(value.name).trim(), data: d } : null;
}
export function transitionAllowed(feature: FeatureId, from: string, to: string): boolean {
  const graph: Record<FeatureId, Record<string, string[]>> = {
    flags: { disabled: ['enabled'], enabled: ['disabled'] },
    cms: { draft: ['published', 'archived'], published: ['draft', 'archived'] },
    forma: { draft: ['published','archived'], published: ['closed','archived'], closed: ['draft','archived'] },
    lms: { draft: ['published','archived'], published: ['draft','archived'] },
    'task-master': { todo: ['doing'], doing: ['todo', 'done'], done: ['todo'] },
    vaulta: { active: ['trashed'], trashed: ['active'] },
    'content-studio': { draft: ['review'], review: ['draft', 'published'], published: ['archived'] },
    'web-builder': { draft: ['published'], published: ['draft', 'archived'] },
    'business-suite': { new: ['qualified', 'lost'], qualified: ['won', 'lost'] },
  };
  return graph[feature][from]?.includes(to) ?? false;
}

export function evaluateFlag(record: SizaRecord, account: string, attributes: Record<string,string> = {}, now=Date.now()): boolean {
  if(typeof record.data.expiresAt==='number'&&record.data.expiresAt<=now)return false;
  const disabled = record.data.disabledAccounts;
  const enabled = record.data.enabledAccounts;
  if (Array.isArray(disabled) && disabled.includes(account)) return false;
  if (Array.isArray(enabled) && enabled.includes(account)) return true;
  if(record.data.associationOnly===true)return false;
  if (record.state !== 'enabled') return false;
  const matches=(rule:Omit<FlagRule,'enabled'>)=>{
    if(!Object.hasOwn(attributes,rule.attribute))return false;
    return rule.operator==='neq'?attributes[rule.attribute]!==rule.values[0]:rule.values.includes(attributes[rule.attribute]);
  };
  for(const segment of flagSegments(record.data.segments)??[]){
    if(segment.mode==='all'?segment.conditions.every(matches):segment.conditions.some(matches))return segment.enabled;
  }
  for(const rule of flagRules(record.data.rules)??[]) {
    if(!Object.hasOwn(attributes,rule.attribute))continue;
    const value=attributes[rule.attribute];
    const matches=rule.operator==='neq'?value!==rule.values[0]:rule.values.includes(value);
    if(matches)return rule.enabled;
  }
  const percent = record.data.rolloutPercent;
  if (typeof percent !== 'number') return true;
  let hash = 2166136261;
  for (const ch of record.id + ':' + account) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100 < percent;
}
