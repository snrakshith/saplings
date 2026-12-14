import type {SizaRecord} from '../../../shared/siza.ts';
import {HttpError} from '../../app/errors.ts';
import {validName} from '../../../shared/validation.ts';
export type TaskQuery={search?:string;status?:string;category?:string;projectId?:string;reminderBefore?:number;favorite?:boolean;dueBefore?:number;dueAfter?:number;overdue?:boolean;after?:string};
export function taskQuery(raw:Record<string,unknown>):TaskQuery{
 const result:TaskQuery={};
 for(const k of Object.keys(raw))if(!['search','status','category','projectId','reminderBefore','favorite','dueBefore','dueAfter','overdue','after'].includes(k))throw new HttpError(400,'invalid_task_query');
 if(raw.search!==undefined){if(typeof raw.search!=='string'||raw.search.length>120)throw new HttpError(400,'invalid_task_query');result.search=raw.search.trim();}
 if(raw.status!==undefined){if(typeof raw.status!=='string'||!['todo','doing','done'].includes(raw.status))throw new HttpError(400,'invalid_task_query');result.status=raw.status;}
 for(const k of ['category','projectId','after'] as const)if(raw[k]!==undefined){if(!validName(raw[k]))throw new HttpError(400,'invalid_task_query');result[k]=raw[k];}
 for(const k of ['favorite','overdue'] as const)if(raw[k]!==undefined){if(raw[k]!=='true'&&raw[k]!=='false')throw new HttpError(400,'invalid_task_query');result[k]=raw[k]==='true';}
 for(const k of ['dueBefore','dueAfter','reminderBefore'] as const)if(raw[k]!==undefined){if(typeof raw[k]!=='string'||!Number.isFinite(Date.parse(raw[k])))throw new HttpError(400,'invalid_task_query');result[k]=Date.parse(raw[k]);}
 if(result.dueBefore!==undefined&&result.dueAfter!==undefined&&result.dueBefore<result.dueAfter)throw new HttpError(400,'invalid_task_query');
 return result;
}
export function matchesTask(row:SizaRecord,q:TaskQuery,favorites:Set<string>,now=Date.now()){
 const d=row.data,due=typeof d.dueAt==='string'?Date.parse(d.dueAt):NaN;
 return (!q.search||[row.name,d.description,d.notes].some(v=>typeof v==='string'&&v.toLowerCase().includes(q.search!.toLowerCase())))&&(!q.status||row.state===q.status)&&(!q.category||d.category===q.category)&&(!q.projectId||d.projectId===q.projectId)&&(q.reminderBefore===undefined||Array.isArray(d.reminders)&&d.reminders.some(x=>typeof x==='string'&&Date.parse(x)<=q.reminderBefore!))&&(q.favorite===undefined||favorites.has(row.id)===q.favorite)&&(q.dueBefore===undefined||due<=q.dueBefore)&&(q.dueAfter===undefined||due>=q.dueAfter)&&(!q.overdue||row.state!=='done'&&due<now);
}
