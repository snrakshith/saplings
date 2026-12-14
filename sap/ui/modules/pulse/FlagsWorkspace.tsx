import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {permits} from '../../../shared/identity.ts';
import type {EventScope} from '../../../shared/contracts.ts';
import type {Flag} from '../../../shared/pulse.ts';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
export function FlagsWorkspace({scope}:{scope:EventScope}){
 const {token,principal}=useSession();const {run,busy,error}=useApi();
 const [draft,setDraft]=useState(JSON.stringify({key:'example',enabled:true,defaultValue:false,rules:[],rollout:100},null,2)),[version,setVersion]=useState(0),[subject,setSubject]=useState('demo-user'),[attributes,setAttributes]=useState('{}'),[items,setItems]=useState<Flag[]>([]),[result,setResult]=useState<unknown>(null),[validation,setValidation]=useState('');
 async function list(){const r=await run<{items:Flag[]}>('/pulse/flags?'+new URLSearchParams({...scope}));if(r)setItems(r.items);}
 return <Panel title="Feature flags and rollout"><p>Flags are scoped to the project and environment selected above.</p><Button disabled={!token||busy} onClick={()=>void list()}>List feature flags</Button>{items.map(flag=><Button type="button" key={flag.key} onClick={()=>{const {version,...input}=flag;setDraft(JSON.stringify(input,null,2));setVersion(version);}}>{flag.key} (v{flag.version})</Button>)}
 <Field label="Flag definition JSON"><textarea value={draft} onChange={e=>setDraft(e.target.value)}/></Field><Field label="Expected flag version"><input type="number" min={0} value={version} onChange={e=>setVersion(Number(e.target.value))}/></Field>
 <Button disabled={!principal||!permits(principal.role,'write')||busy} onClick={async()=>{setValidation('');try{const flag=JSON.parse(draft);const r=await run<Flag>('/pulse/flags',{...scope,flag,expectedVersion:version});if(r){setVersion(r.version);setResult(r);await list();}}catch{setValidation('Invalid flag JSON');}}}>Save flag</Button>
 <Field label="Evaluation subject"><input value={subject} onChange={e=>setSubject(e.target.value)}/></Field><Field label="Evaluation attributes JSON"><textarea value={attributes} onChange={e=>setAttributes(e.target.value)}/></Field><Button disabled={!token||busy} onClick={async()=>{setValidation('');try{const flag=JSON.parse(draft);setResult(await run('/pulse/flags/evaluate',{...scope,key:flag.key,distinctId:subject,attributes:JSON.parse(attributes)}));}catch{setValidation('Invalid JSON');}}}>Evaluate saved flag</Button>{(validation||error)&&<Notice error>{validation||error}</Notice>}<Result value={result}/></Panel>;
}
