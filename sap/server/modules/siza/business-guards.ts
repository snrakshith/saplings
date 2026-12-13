import type { Collection } from 'mongodb';
import type { JsonObject } from '../../../shared/contracts.ts';
import type { BusinessResource, BusinessRecord } from '../../../shared/business.ts';
import { transactionOptions } from '../../db/transaction.ts';
import { HttpError } from '../../app/errors.ts';

type Row=BusinessRecord & {tenantId:string};
const time=(v:unknown)=>Date.parse(String(v));
const days=(s:unknown,e:unknown)=>Math.round((time(e)-time(s))/86400000)+1;
const overlap=(a:JsonObject,b:JsonObject)=>time(a.startAt)<time(b.endAt)&&time(a.endAt)>time(b.startAt);
export async function guardBusiness(rows:Collection<Row>,tenantId:string,resource:BusinessResource,id:string|null,data:JsonObject,state:string){
 if(['cancelled','rejected'].includes(state))return;
 const fetch=async (r:BusinessResource,filter:Record<string,unknown>={})=>{
  const found=await rows.find({tenantId,resource:r,...filter},transactionOptions()).limit(1001).toArray();
  if(found.length>1000)throw new HttpError(409,'guard_scope_limit');
  return found.filter(x=>x.id!==id);
 };
 const active=(x:Row)=>!['cancelled','rejected'].includes(x.state);
 const approved=(x:Row)=>['approved','completed'].includes(x.state);
 const dayAt=(v:unknown)=>new Date(typeof v==='number'?v:time(v)).toISOString().slice(0,10);
 const clashes=(leave:JsonObject,shift:JsonObject)=>String(leave.startDate)<=dayAt(time(shift.endAt)-1)&&String(leave.endDate)>=dayAt(shift.startAt);
 if(['demo_requests','workforce_shifts','time_entries','timesheets'].includes(resource)){
  const field=resource==='demo_requests'?'presenterId':'employeeId';
  const peers=await fetch(resource,{['data.'+field]:{$eq:data[field]}});
  if(peers.some(x=>active(x)&&overlap(x.data,data)))throw new HttpError(409,'overlapping_schedule');
 }
 if(resource==='workforce_shifts'){
  const employees=await fetch('employees',{id:{$eq:data.employeeId},state:'active'});
  if(!employees.length)throw new HttpError(409,'active_employee_required');
  const leave=await fetch('leave_requests',{'data.employeeId':{$eq:data.employeeId}});
  if(leave.some(x=>approved(x)&&clashes(x.data,data)))throw new HttpError(409,'approved_leave_conflict');
  const availability=await fetch('workforce_availability',{'data.employeeId':{$eq:data.employeeId},state:'active'});
  if(!availability.some(x=>time(x.data.startAt)<=time(data.startAt)&&time(x.data.endAt)>=time(data.endAt)))throw new HttpError(409,'availability_required');
 }
 if(resource==='time_entries'){
  const shifts=await fetch('workforce_shifts',{id:{$eq:data.shiftId}});
  if(!shifts.some(x=>approved(x)&&x.data.employeeId===data.employeeId&&time(x.data.startAt)<=time(data.startAt)&&time(x.data.endAt)>=time(data.endAt)))throw new HttpError(409,'approved_shift_required');
  const duration=(time(data.endAt)-time(data.startAt))/60000;
  if(Number(data.breakMinutes)>=duration||!Number.isInteger(duration))throw new HttpError(400,'invalid_break_duration');
 }
 if(resource==='timesheets'&&approved({state} as Row)){
  const entries=await fetch('time_entries',{'data.employeeId':{$eq:data.employeeId},state:'completed'});
  const shifts=await fetch('workforce_shifts',{'data.employeeId':{$eq:data.employeeId}});
  const eligible=entries.filter(x=>time(x.data.startAt)>=time(data.startAt)&&time(x.data.endAt)<=time(data.endAt)&&shifts.some(s=>s.id===x.data.shiftId&&(s.data.projectId??'')===(data.projectId??'')));
  const minutes=eligible.reduce((n,x)=>n+(time(x.data.endAt)-time(x.data.startAt))/60000-Number(x.data.breakMinutes),0);
  if(!eligible.length||minutes!==data.minutes)throw new HttpError(409,'timesheet_minutes_mismatch');
 }
 if(resource==='leave_requests'&&state==='approved'){
  const year=String(data.startDate).slice(0,4);
  if(String(data.endDate).slice(0,4)!==year)throw new HttpError(400,'split_leave_by_year');
  const policies=await fetch('leave_policies',{'data.leaveType':{$eq:data.leaveType},state:'active'});
  if(policies.length!==1)throw new HttpError(409,'leave_policy_required');
  const shifts=await fetch('workforce_shifts',{'data.employeeId':{$eq:data.employeeId}});
  if(shifts.some(x=>approved(x)&&clashes(data,x.data)))throw new HttpError(409,'approved_shift_conflict');
  const used=(await fetch('leave_requests',{'data.employeeId':{$eq:data.employeeId}})).filter(x=>approved(x)&&String(x.data.startDate).startsWith(year)&&x.data.leaveType===data.leaveType);
  if(used.some(x=>String(x.data.startDate)<=String(data.endDate)&&String(x.data.endDate)>=String(data.startDate)))throw new HttpError(409,'overlapping_leave');
  if(used.reduce((n,x)=>n+days(x.data.startDate,x.data.endDate),0)+days(data.startDate,data.endDate)>Number(policies[0].data.annualDays))throw new HttpError(409,'leave_entitlement_exceeded');
 }
}
