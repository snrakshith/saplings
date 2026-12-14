import {useState} from 'react';
import {useSession} from '../../app/session.tsx';
import {useApi} from '../../app/api.ts';
import {permits} from '../../../shared/identity.ts';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
const desiredExample={kind:'Deployment',metadata:{name:'api',namespace:'demo'},spec:{replicas:2}};
export function DriftWorkspace(){
 const {principal}=useSession(),{run,busy,error}=useApi();
 const allowed=!!principal&&permits(principal.role,'members');
 const [desired,setDesired]=useState(JSON.stringify(desiredExample,null,2)),[observed,setObserved]=useState(JSON.stringify({...desiredExample,spec:{replicas:1}},null,2)),[result,setResult]=useState<unknown>(),[invalid,setInvalid]=useState(false);
 return <Panel title="Infrastructure drift preview"><p>Compare supplied fixture manifests. No cluster connection, live inventory or remediation is performed.</p><form onSubmit={async e=>{e.preventDefault();setInvalid(false);setResult(undefined);let input:unknown;try{input={desired:JSON.parse(desired),observed:JSON.parse(observed)};}catch{setInvalid(true);return;}setResult(await run('/podium/infrastructure/drift-preview',input));}}><Field label="Desired resource JSON"><textarea value={desired} onChange={e=>setDesired(e.target.value)}/></Field><Field label="Observed resource JSON"><textarea value={observed} onChange={e=>setObserved(e.target.value)}/></Field><Button disabled={!allowed||busy}>Compare resource manifests</Button></form>{invalid&&<Notice error>Enter valid JSON.</Notice>}{error&&<Notice error>{error}</Notice>}<Result value={result}/></Panel>;
}
