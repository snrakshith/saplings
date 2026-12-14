import { jsonObject } from './validation.ts';
export interface Question { prompt: string; choices: string[]; correct: number }
export interface AssessmentInput { questions: Question[]; passPercent: number; maxAttempts?:number }
export function assessmentInput(value: unknown): AssessmentInput | null {
  if (!jsonObject(value) || !Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 30 ||
      typeof value.passPercent !== 'number' || !Number.isInteger(value.passPercent) || value.passPercent < 1 || value.passPercent > 100) return null;
  if(value.maxAttempts!==undefined&&(typeof value.maxAttempts!=='number'||!Number.isInteger(value.maxAttempts)||value.maxAttempts<1||value.maxAttempts>10))return null;
  const questions: Question[] = [];
  for (const item of value.questions) {
    if (!jsonObject(item) || typeof item.prompt !== 'string' || !item.prompt.trim() || item.prompt.length > 500 ||
      !Array.isArray(item.choices) || item.choices.length < 2 || item.choices.length > 6 ||
      !item.choices.every((v): v is string => typeof v === 'string' && !!v.trim() && v.length <= 300) ||
      typeof item.correct !== 'number' || !Number.isInteger(item.correct) || item.correct < 0 || item.correct >= item.choices.length) return null;
    questions.push({ prompt: item.prompt, choices: item.choices, correct: item.correct });
  }
  return { questions, passPercent: value.passPercent,...(value.maxAttempts===undefined?{}:{maxAttempts:value.maxAttempts as number}) };
}

import type {JsonObject} from './contracts.ts';
import {validName} from './validation.ts';
export type CourseSection={id:string;title:string;chapterId:string;chapterTitle:string};
/** Original LMS chapter/section model: only published, non-deleted sections contribute to progress. */
export function courseSections(data:JsonObject):CourseSection[]{
 if(!Array.isArray(data.chapters))return Array.isArray(data.lessons)?data.lessons.map((x,i)=>({id:String(i),title:String(x),chapterId:'legacy',chapterTitle:'Lessons'})):[];
 const result:CourseSection[]=[];for(const chapter of data.chapters){if(!jsonObject(chapter)||chapter.deletedAt||!Array.isArray(chapter.sections))continue;for(const section of chapter.sections){if(!jsonObject(section)||section.deletedAt||section.status!=='published')continue;result.push({id:String(section.id),title:String(section.title),chapterId:String(chapter.id),chapterTitle:String(chapter.title)});}}return result;
}
export function normalizeCourseData(data:JsonObject):JsonObject|null{
 for(const key of ['description','category','subCategory'] as const)if(data[key]!==undefined&&(typeof data[key]!=='string'||String(data[key]).length>10000))return null;
 for(const key of ['prerequisites','tags'] as const)if(data[key]!==undefined&&(!Array.isArray(data[key])||data[key].length>50||!data[key].every(x=>typeof x==='string'&&!!x.trim()&&x.length<=500)))return null;
 for(const key of ['price','discount','duration'] as const)if(data[key]!==undefined&&(typeof data[key]!=='number'||!Number.isFinite(data[key])||Number(data[key])<0))return null;
 if(typeof data.discount==='number'&&data.discount>100)return null;
 if(typeof data.price==='number'&&data.price>0)data={...data,enrollmentApproval:true};
 if(data.certificateValidityDays!==undefined&&(typeof data.certificateValidityDays!=='number'||!Number.isInteger(data.certificateValidityDays)||data.certificateValidityDays<1||data.certificateValidityDays>3650))return null;
 if(data.enrollmentApproval!==undefined&&typeof data.enrollmentApproval!=='boolean')return null;
 if(data.chapters===undefined)return Array.isArray(data.lessons)&&data.lessons.length>0&&data.lessons.length<=50&&data.lessons.every(x=>typeof x==='string'&&!!x.trim()&&x.length<=16000)?data:null;
 if(!Array.isArray(data.chapters)||!data.chapters.length||data.chapters.length>25)return null;
 const ids=new Set<string>();let count=0;const title=(x:unknown)=>typeof x==='string'&&!!x.trim()&&x.length<=500;
 for(const chapter of data.chapters){if(!jsonObject(chapter)||!validName(chapter.id)||ids.has(chapter.id)||!title(chapter.title)||!Array.isArray(chapter.sections)||!chapter.sections.length||chapter.deletedAt!==undefined&&chapter.deletedAt!==null&&typeof chapter.deletedAt!=='string')return null;ids.add(chapter.id);for(const s of chapter.sections){if(++count>50||!jsonObject(s)||!validName(s.id)||ids.has(s.id)||!title(s.title)||!['draft','published'].includes(String(s.status))||s.deletedAt!==undefined&&s.deletedAt!==null&&typeof s.deletedAt!=='string')return null;ids.add(s.id);}}
 const published=courseSections(data);return {...data,lessons:published.map(s=>s.title)};
}
