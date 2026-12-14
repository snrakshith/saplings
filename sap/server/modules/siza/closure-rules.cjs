// Shared deterministic helpers. Domain authorization and tenant checks remain at the API boundary.
function mergeGrants(direct,teams){
 const result=Object.create(null);
 for(const grants of [direct,...teams]){
  if(!grants||typeof grants!=='object'||Array.isArray(grants))throw Error('invalid_grants');
  for(const [key,value] of Object.entries(grants)){
   if(['__proto__','prototype','constructor'].includes(key)||!['read','write'].includes(value))throw Error('invalid_grant');
   if(result[key]!=='write')result[key]=value;
  }
 }
 return {...result};
}
function normalizeTags(tags){
 if(!Array.isArray(tags)||tags.length>20)throw Error('invalid_tags');
 return [...new Set(tags.map(tag=>{if(typeof tag!=='string')throw Error('invalid_tag');const value=tag.trim().toLowerCase();if(!/^[a-z0-9][a-z0-9 _-]{0,39}$/.test(value))throw Error('invalid_tag');return value;}))].sort();
}
function retryDelay(attempt){if(!Number.isInteger(attempt)||attempt<1||attempt>8)throw Error('invalid_attempt');return Math.min(300000,1000*2**attempt);}
function validateCalendar(calendar){
 if(!calendar||typeof calendar.timezone!=='string'||calendar.timezone.length>100||!Array.isArray(calendar.weekdays)||calendar.weekdays.length<5||calendar.weekdays.length>7||new Set(calendar.weekdays).size!==calendar.weekdays.length||calendar.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6)||!Number.isInteger(calendar.startHour)||!Number.isInteger(calendar.endHour)||calendar.startHour<0||calendar.endHour>24||calendar.endHour-calendar.startHour<4)throw Error('invalid_calendar');
 const holidays=calendar.holidays??[];if(!Array.isArray(holidays)||holidays.length>100||new Set(holidays).size!==holidays.length||holidays.some(d=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d))throw Error('invalid_holidays');
 new Intl.DateTimeFormat('en-US',{timeZone:calendar.timezone}).format(0);
 return calendar;
}
// Count actual elapsed minutes during configured local working hours, including DST.
// The upper bound prevents runaway calendars. Minutes use UTC boundaries and preserve the initial partial minute.
function businessDeadline(start,hours,calendar){
 if(!Number.isSafeInteger(hours)||hours<1||hours>720)throw Error('invalid_duration');
 return advanceWorkingTime(start,hours*3600000,calendar);
}
function advanceWorkingTime(start,duration,calendar){
 if(!Number.isFinite(start)||!Number.isSafeInteger(duration)||duration<0||duration>366*86400000)throw Error('invalid_duration');
 if(!calendar)return start+duration;
 validateCalendar(calendar);
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:calendar.timezone,weekday:'short',hour:'2-digit',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit'});
 const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],days=new Set(calendar.weekdays),holidays=new Set(calendar.holidays??[]);
 let t=start,remaining=duration;
 const cap=start+366*86400000;
 while(remaining>0&&t<cap){
  const parts=fmt.formatToParts(t),day=weekdays.indexOf(parts.find(p=>p.type==='weekday')?.value),hour=Number(parts.find(p=>p.type==='hour')?.value);
  const step=Math.min(60000-((t%60000+60000)%60000),remaining);
  const date=['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
  if(days.has(day)&&hour>=calendar.startHour&&hour<calendar.endHour&&!holidays.has(date)){remaining-=step;t+=step;}
  else t+=60000-((t%60000+60000)%60000);
 }
 if(remaining>0)throw Error('calendar_duration_exceeded');
 return t;
}
function remainingWorkingTime(start,end,calendar){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end-start>366*86400000)throw Error('invalid_duration');
 if(end<=start)return 0;if(!calendar)return end-start;
 validateCalendar(calendar);
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:calendar.timezone,weekday:'short',hour:'2-digit',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit'});
 const days=new Set(calendar.weekdays),holidays=new Set(calendar.holidays??[]),weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 let total=0;for(let t=start;t<end;){const parts=fmt.formatToParts(t),get=k=>parts.find(p=>p.type===k)?.value,day=weekdays.indexOf(get('weekday')),hour=Number(get('hour')),date=['year','month','day'].map(get).join('-'),step=Math.min(end-t,60000-((t%60000+60000)%60000));if(days.has(day)&&hour>=calendar.startHour&&hour<calendar.endHour&&!holidays.has(date))total+=step;t+=step;}return total;
}
function pauseSla(now,ticket){
 const response=ticket.first_response_at||!ticket.response_due_at?null:remainingWorkingTime(now,+new Date(ticket.response_due_at),ticket.sla_calendar);
 const resolution=ticket.resolution_due_at?remainingWorkingTime(now,+new Date(ticket.resolution_due_at),ticket.sla_calendar):null;
 if((response!==null&&response===0)||(resolution!==null&&resolution===0))throw Error('sla_already_overdue');
 return {at:now,response,resolution,calendar:ticket.sla_calendar??null};
}
function resumeSla(now,pause){
 if(!pause||!Number.isFinite(pause.at)||now<pause.at)throw Error('invalid_pause');
 return {response:pause.response===null?null:advanceWorkingTime(now,pause.response,pause.calendar),resolution:pause.resolution===null?null:advanceWorkingTime(now,pause.resolution,pause.calendar)};
}
module.exports={mergeGrants,normalizeTags,retryDelay,validateCalendar,businessDeadline,advanceWorkingTime,remainingWorkingTime,pauseSla,resumeSla};
