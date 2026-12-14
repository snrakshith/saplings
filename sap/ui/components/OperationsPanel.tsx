import {useEffect,useState} from 'react';
import {useApi} from '../app/api.ts';
import {useSession} from '../app/session.tsx';
import {operationEndpoint} from '../../shared/operation-endpoint.ts';
import {permits} from '../../shared/identity.ts';
import {Button,Field,Panel,Notice,Result} from './primitives.tsx';
export type Operation={label:string;path:string;method:'GET'|'POST';sample?:unknown};
export function OperationsPanel({title,description,operations}:{title:string;description:string;operations:Operation[]}){
 const {token,principal}=useSession(),{run,busy,error}=useApi(),[index,setIndex]=useState(0),[path,setPath]=useState(operations[0]?.path??''),[raw,setRaw]=useState(JSON.stringify(operations[0]?.sample??{},null,2)),[result,setResult]=useState<unknown>(),[message,setMessage]=useState(''),[secret,setSecret]=useState('');
 const allowed=!!principal&&permits(principal.role,'members'),op=operations[index]??operations[0];
 useEffect(()=>{setResult(undefined);setSecret('');setMessage('');},[token]);
 function choose(i:number){setIndex(i);setPath(operations[i].path);setRaw(JSON.stringify(operations[i].sample??{},null,2));setResult(undefined);setSecret('');setMessage('');}
 return <Panel title={title}><p>{description}</p><Field label={title+' action'}><select value={index} onChange={e=>choose(Number(e.target.value))}>{operations.map((x,i)=><option key={x.label} value={i}>{x.label}</option>)}</select></Field><form onSubmit={async e=>{e.preventDefault();setSecret('');setMessage('');let body:unknown;if(op.method==='POST'){try{body=JSON.parse(raw);}catch{setMessage('Invalid JSON');return;}}if(!operationEndpoint(op.path,path)){setMessage('Fill the scoped resource identifier. The endpoint must match the selected action.');return;}const r=await run<unknown>(path,op.method==='POST'?body:undefined);if(r&&typeof r==='object'&&!Array.isArray(r)&&'token'in r&&typeof r.token==='string'){const {token:issued,...rest}=r;setSecret(issued);setResult(rest);}else setResult(r);}}><Field label={title+' endpoint'}><input value={path} readOnly={!op.path.includes(':id')} onChange={e=>setPath(e.target.value)} /></Field>{op.method==='POST'&&<Field label={title+' configuration'}><textarea rows={12} value={raw} onChange={e=>setRaw(e.target.value)}/></Field>}<Button disabled={!allowed||busy}>Run {op.label}</Button></form>{secret&&<><Notice>Copy the issued credential now. It is shown once.</Notice><Field label="Issued credential"><input readOnly value={secret}/></Field><Button onClick={()=>setSecret('')}>Hide credential</Button></>}{(message||error)&&<Notice error>{message||error}</Notice>}<Result value={result}/></Panel>;
}
