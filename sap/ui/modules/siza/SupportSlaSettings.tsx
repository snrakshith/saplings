import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice} from '../../components/primitives.tsx';
type Policy={responseHours:number;resolutionHours:number};
type Settings={calendar:{timezone:string;weekdays:number[];startHour:number;endHour:number;holidays?:string[]}|null;policies:Record<string,Policy>};
export function SupportSlaSettings(){
 const {run,busy,error}=useApi();
 const [value,setValue]=useState<Settings|null>(null);
 async function load(){const r=await run<Settings>('/siza/support/sla/settings');if(r)setValue(r);}
 const calendar=value?.calendar;
 return <section><h4>Support SLA policies</h4><Button disabled={busy} onClick={()=>void load()}>Load SLA policies</Button>
 {value&&<><Field label="Use business hours"><input type="checkbox" checked={!!calendar} onChange={e=>setValue({...value,calendar:e.target.checked?{timezone:'Asia/Kolkata',weekdays:[1,2,3,4,5],startHour:9,endHour:17,holidays:[]}:null})}/></Field>
 {calendar&&<><Field label="IANA time zone"><input value={calendar.timezone} onChange={e=>setValue({...value,calendar:{...calendar,timezone:e.target.value}})}/></Field><Field label="Working weekdays"><div>{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((day,i)=><label key={day}><input type="checkbox" checked={calendar.weekdays.includes(i)} onChange={e=>setValue({...value,calendar:{...calendar,weekdays:e.target.checked?[...calendar.weekdays,i]:calendar.weekdays.filter(d=>d!==i)}})}/>{day}</label>)}</div></Field><Field label="Start hour"><input type="number" min={0} max={20} value={calendar.startHour} onChange={e=>setValue({...value,calendar:{...calendar,startHour:Number(e.target.value)}})}/></Field><Field label="End hour"><input type="number" min={4} max={24} value={calendar.endHour} onChange={e=>setValue({...value,calendar:{...calendar,endHour:Number(e.target.value)}})}/></Field><Field label="Holidays (YYYY-MM-DD, one per line)"><textarea value={(calendar.holidays??[]).join('\n')} onChange={e=>setValue({...value,calendar:{...calendar,holidays:e.target.value.split('\n')}})}/></Field></>}
 {Object.entries(value.policies).map(([priority,policy])=><div key={priority}><Field label={priority+' response hours'}><input type="number" min={1} max={720} value={policy.responseHours} onChange={e=>setValue({...value,policies:{...value.policies,[priority]:{...policy,responseHours:Number(e.target.value)}}})}/></Field><Field label={priority+' resolution hours'}><input type="number" min={1} max={720} value={policy.resolutionHours} onChange={e=>setValue({...value,policies:{...value.policies,[priority]:{...policy,resolutionHours:Number(e.target.value)}}})}/></Field></div>)}
 <p>Changes apply to new tickets. Existing tickets retain their calendar and policy snapshot.</p><Button disabled={busy} onClick={async()=>{const r=await run<Settings>('/siza/support/sla/settings',{...value,calendar:calendar?{...calendar,holidays:calendar.holidays?.map(x=>x.trim()).filter(Boolean)}:null});if(r)setValue(r);}}>Save SLA settings</Button></>}{error&&<Notice error>{error}</Notice>}</section>;
}
