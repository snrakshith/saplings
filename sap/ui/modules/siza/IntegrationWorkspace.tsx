import {useState} from 'react';import {useApi} from '../../app/api.ts';import {useSession} from '../../app/session.tsx';import {Button,Field,Panel,Result,Notice} from '../../components/primitives.tsx';
const examples={
 'form-lead':{formId:'',responseId:'',nameIndex:0,emailIndex:1,consentIndex:2},
 'form-ticket':{formId:'',responseId:'',customerId:'',nameIndex:0,descriptionIndex:1,priority:'normal'},
 'cms-knowledge':{documentId:'',revision:2},
 'crm-customer':{opportunityId:''},
 'crm-discovery':{opportunityId:'',requirements:'',stakeholders:'',qualification:''},
 'hr-member-link':{employeeId:'',userId:''},
 'hr-training':{employeeId:'',courseId:'',revision:2},
 'hr-training-sync':{assignmentId:''},
};
export function IntegrationWorkspace(){
 const {principal}=useSession(),{run,busy,error}=useApi();const [kind,setKind]=useState<keyof typeof examples>('form-lead'),[data,setData]=useState(JSON.stringify(examples['form-lead'],null,2)),[result,setResult]=useState<unknown>(null),[message,setMessage]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState('');
 if(!principal||!['owner','admin'].includes(principal.role))return null;
 return <Panel title="Native Siza integrations"><p>Convert saved form responses into leads or support tickets, publish CMS documents into knowledge articles, and convert won CRM opportunities into customers. Each operation stores an idempotent receipt. Lead conversion requires a consent-marked yes/no question with a recorded affirmative response. HR links require an active matching member email. No external service is contacted.</p><Field label="Integration workflow"><select value={kind} onChange={e=>{const k=e.target.value as keyof typeof examples;setKind(k);setData(JSON.stringify(examples[k],null,2));}}>{Object.keys(examples).map(k=><option key={k}>{k}</option>)}</select></Field><Field label="Integration input (JSON)"><textarea value={data} onChange={e=>setData(e.target.value)}/></Field><Button disabled={busy} onClick={async()=>{setMessage('');try{setResult(await run('/siza/integrations/'+kind,JSON.parse(data)));}catch{setMessage('Invalid integration input JSON.');}}}>Run integration</Button><Button disabled={busy} onClick={async()=>setResult(await run('/siza/integrations/receipts'))}>View integration receipts</Button><Field label="Payroll preview start"><input type="date" value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="Payroll preview end"><input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></Field><Button disabled={busy||!start||!end} onClick={async()=>setResult(await run('/siza/integrations/payroll-preview?'+new URLSearchParams({start,end})))}>Preview completed timesheets</Button>{(error||message)&&<Notice error>{error||message}</Notice>}<Result value={result}/></Panel>;
}
