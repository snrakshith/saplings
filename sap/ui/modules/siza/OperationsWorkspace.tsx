import {TaskProjectWorkspace} from './TaskProjectWorkspace.tsx';
import {useEffect,useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
import {permits} from '../../../shared/identity.ts';
import type {FeatureId,SizaRecord} from '../../../shared/siza.ts';
export function OperationsWorkspace({feature,items}:{feature:FeatureId;items:SizaRecord[]}){
 const {token,principal}=useSession(),{run,busy,error}=useApi(),[raw,setRaw]=useState(''),[result,setResult]=useState<unknown>(),[selected,setSelected]=useState(''),[comment,setComment]=useState(''),[project,setProject]=useState('default'),[environment,setEnvironment]=useState('development'),[message,setMessage]=useState('');
 const writable=!!principal&&permits(principal.role,'write'),admin=!!principal&&permits(principal.role,'members');
 useEffect(()=>{setRaw('');setResult(undefined);setSelected('');setComment('');setMessage('');},[token,feature]);
 if(feature==='task-master')return <TaskProjectWorkspace/>;
 if(!['flags','task-master','cms','content-studio','web-builder','lms'].includes(feature))return null;
 const account=feature==='flags',task=false,base=account?'/siza/features/flags/accounts':'/siza/features/task-master/projects';
 const sample=account?{projectId:project,environment,account:'account-one',expectedRevision:0,active:true,expiresAt:null,attributes:{plan:'pro'},poc:{name:'',escalationMail:'',oncallId:''}}:{name:'Project',description:'',owner:principal?.userId??'',members:[],state:'active',expectedRevision:0};
 const current=items.find(x=>x.id===selected);
 return <Panel title={account?'DCS account associations':task?'TaskMaster project administration':'Revision-bound publication review'}>
 {account||task?<><p>{account?'Registered-account flags use server-owned attributes and expiry; set requireRegisteredAccount in flag data.':'Create project, assign active members and use the returned project ID in task data.'}</p>{account&&<><Field label="DCS project"><input value={project} onChange={e=>setProject(e.target.value)}/></Field><Field label="DCS environment"><select value={environment} onChange={e=>setEnvironment(e.target.value)}>{['development','staging','production'].map(x=><option key={x}>{x}</option>)}</select></Field></>}
 <Button disabled={!token||busy||account&&!admin} onClick={async()=>setResult(await run(base+(account?'?'+new URLSearchParams({projectId:project,environment}):'')))}>Load {account?'accounts':'projects'}</Button><Button disabled={!writable||busy} onClick={()=>setRaw(JSON.stringify(sample,null,2))}>New {account?'account':'project'} definition</Button><Field label={account?'Account definition':'Project definition'}><textarea rows={12} value={raw} onChange={e=>setRaw(e.target.value)}/></Field><Button disabled={busy||!writable||account&&!admin||!raw} onClick={async()=>{setMessage('');let input:unknown;try{input=JSON.parse(raw);}catch{setMessage('Invalid JSON');return;}setResult(await run(base,input));}}>Save {account?'account':'project'}</Button></>:<><p>Set approvalRequired to true in content data. Approval applies only to the reviewed revision; edits invalidate approval.</p><Field label="Content record for review"><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a record</option>{items.map(x=><option key={x.id} value={x.id}>{x.name} · revision {x.revision}</option>)}</select></Field><Field label="Review comment"><textarea value={comment} onChange={e=>setComment(e.target.value)}/></Field><Button disabled={!writable||!current||busy} onClick={async()=>setResult(await run('/siza/features/'+feature+'/'+selected+'/reviews'))}>Review history</Button>{['request','approve','reject'].map(action=><Button key={action} disabled={!writable||!current||busy||action!=='request'&&!admin} onClick={async()=>setResult(await run('/siza/features/'+feature+'/'+selected+'/reviews',{revision:current?.revision,action,comment}))}>{action} publication review</Button>)}</>}
 {message&&<Notice error>{message}</Notice>}{error&&<Notice error>{error}</Notice>}<Result value={result}/></Panel>;
}
