import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel} from '../../components/primitives.tsx';
interface Key {id:string;name:string;environment:string;projectId?:string;expiresAt:string}
export function SdkWorkspace(){
 const {principal}=useSession();const {run,busy,error}=useApi();const [name,setName]=useState(''),[env,setEnv]=useState('development'),[projectId,setProjectId]=useState('default'),[keys,setKeys]=useState<Key[]>([]),[secret,setSecret]=useState('');
 if(!principal||!['owner','admin'].includes(principal.role))return null;
 const refresh=async()=>{const value=await run<{items:Key[]}>('/siza/sdk/keys');if(value)setKeys(value.items);};
 return <Panel title="Siza SDK credentials"><p>Read-only server-side configuration and flag evaluation, scoped to one tenant, project dimension and environment. Never embed the credential in a public application.</p>
 <form onSubmit={async e=>{e.preventDefault();setSecret('');const value=await run<{token:string}>('/siza/sdk/keys',{name,environment:env,projectId,days:30});if(value){setSecret(value.token);await refresh();}}}>
 <Field label="Credential name"><input required value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="SDK project dimension"><input required value={projectId} onChange={e=>setProjectId(e.target.value)}/></Field><Field label="SDK environment"><select value={env} onChange={e=>setEnv(e.target.value)}>{['development','staging','production'].map(x=><option key={x}>{x}</option>)}</select></Field><Button disabled={busy}>Issue 30-day key</Button><Button type="button" disabled={busy} onClick={refresh}>List keys</Button></form>
 {secret&&<Field label="Copy credential now (shown once)"><input readOnly value={secret}/></Field>}{keys.map(k=><article key={k.id}><strong>{k.name}</strong> · {k.projectId??'default'} · {k.environment} · {new Date(k.expiresAt).toLocaleString()}<Button disabled={busy} onClick={async()=>{if(await run('/siza/sdk/keys/'+k.id+'/revoke',{})){setSecret('');await refresh();}}}>Revoke</Button></article>)}{error&&<Notice error>{error}</Notice>}</Panel>;
}
