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
 new Intl.DateTimeFormat('en-US',{timeZone:calendar.timezone}).format(0);
 return calendar;
}
// Count actual elapsed minutes during configured local working hours, including DST.
// The upper bound prevents runaway calendars. Minutes use UTC boundaries and preserve the initial partial minute.
function businessDeadline(start,hours,calendar){
 validateCalendar(calendar);
 if(!Number.isFinite(start)||!Number.isSafeInteger(hours)||hours<1||hours>720)throw Error('invalid_duration');
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:calendar.timezone,weekday:'short',hour:'2-digit',hourCycle:'h23'});
 const weekdays=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],days=new Set(calendar.weekdays);
 let t=start,remaining=hours*3600000;
 const cap=start+366*86400000;
 while(remaining>0&&t<cap){
  const parts=fmt.formatToParts(t),day=weekdays.indexOf(parts.find(p=>p.type==='weekday')?.value),hour=Number(parts.find(p=>p.type==='hour')?.value);
  const step=Math.min(60000-((t%60000+60000)%60000),remaining);
  if(days.has(day)&&hour>=calendar.startHour&&hour<calendar.endHour){remaining-=step;t+=step;}
  else t+=60000-((t%60000+60000)%60000);
 }
 if(remaining>0)throw Error('calendar_duration_exceeded');
 return t;
}
module.exports={mergeGrants,normalizeTags,retryDelay,validateCalendar,businessDeadline};
