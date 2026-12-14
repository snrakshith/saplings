import {useState} from 'react';
import type {EventScope} from '../../../shared/contracts.ts';
import {permits} from '../../../shared/identity.ts';
import {useSession} from '../../app/session.tsx';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
export function ProfilesWorkspace({scope}:{scope:EventScope}){
 const {principal}=useSession(),{run,busy,error}=useApi();
 const allowed=!!principal&&permits(principal.role,'members');
 const [subject,setSubject]=useState(''),[alias,setAlias]=useState(''),[properties,setProperties]=useState('{}'),[result,setResult]=useState<unknown>(),[validation,setValidation]=useState('');
 return <Panel title="Identity profiles"><p>Associate anonymous events with an identified subject in the selected project and environment.</p><Field label="Profile distinct ID"><input value={subject} onChange={e=>setSubject(e.target.value)}/></Field><Field label="Anonymous alias"><input value={alias} onChange={e=>setAlias(e.target.value)}/></Field><Field label="Profile properties JSON"><textarea value={properties} onChange={e=>setProperties(e.target.value)}/></Field>
 <Button disabled={!allowed||busy||!subject} onClick={async()=>{setValidation('');try{setResult(await run('/pulse/analytics/identify',{...scope,distinctId:subject,properties:JSON.parse(properties),...(alias?{anonymousId:alias}:{})}));}catch{setValidation('Invalid JSON');}}}>Save profile</Button>
 <Button disabled={!allowed||busy||!subject} onClick={async()=>setResult(await run('/pulse/analytics/profile?'+new URLSearchParams({...scope,distinctId:subject})))}>View profile</Button>{(validation||error)&&<Notice error>{validation||error}</Notice>}<Result value={result}/></Panel>;
}
