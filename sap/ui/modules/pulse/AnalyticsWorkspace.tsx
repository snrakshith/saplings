import {useState} from 'react';
import type {EventScope} from '../../../shared/contracts.ts';
import {permits} from '../../../shared/identity.ts';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
export function AnalyticsWorkspace({scope}:{scope:EventScope}){
 const {principal}=useSession(),{run,busy,error}=useApi();const [days,setDays]=useState(14),[event,setEvent]=useState('page_view'),[steps,setSteps]=useState('page_view\ncheckout'),[result,setResult]=useState<unknown>();
 const enabled=!!principal&&permits(principal.role,'members');
 async function report(kind:string){setResult(await run('/pulse/analytics/'+kind,{...scope,days,...(kind==='funnel'?{steps:steps.split('\n').map(x=>x.trim()).filter(Boolean)}:event?{event}:{})}));}
 return <Panel title="Product analytics"><p>UTC receipt-time reports for the selected project and environment. Retention cohorts start within the selected window; incomplete days display null. Reports exceeding 20,000 events require a smaller window.</p><Field label="Analytics days"><input type="number" min={1} max={90} value={days} onChange={e=>setDays(Number(e.target.value))}/></Field><Field label="Analytics event (blank for all trends)"><input value={event} onChange={e=>setEvent(e.target.value)}/></Field><Field label="Funnel steps (one per line)"><textarea value={steps} onChange={e=>setSteps(e.target.value)}/></Field><Button disabled={!enabled||busy} onClick={()=>void report('trends')}>Run trends</Button><Button disabled={!enabled||busy} onClick={()=>void report('funnel')}>Run funnel</Button><Button disabled={!enabled||busy||!event.trim()} onClick={()=>void report('retention')}>Run retention</Button>{error&&<Notice error>{error}</Notice>}<Result value={result}/></Panel>;
}
