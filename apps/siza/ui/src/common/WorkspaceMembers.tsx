import {useEffect,useState} from 'react';
type Member={id:string;email:string;role:string;disabled:boolean};
const domains=['ads','crm','presales','support','hrms','hrms-private','wfm','lms','cms','forms','crm-all','support-all','support-portal','export'];
export default function WorkspaceMembers(){
 const [members,setMembers]=useState<Member[]>([]),[id,setId]=useState(''),[email,setEmail]=useState(''),[role,setRole]=useState('viewer'),[grants,setGrants]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const token=sessionStorage.getItem('sapling_token');
 async function request(path='',method='GET',body?:unknown){
  if(!token)throw Error('Connect your workspace first');
  const res=await fetch('/business-suite/api/workspace/members'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!res.ok)throw Error('Membership request denied or unavailable: '+res.status);
  return res.status===204?null:res.json();
 }
 async function load(){try{setMembers(await request());setError('');}catch(e){setMembers([]);setError(String(e));}}
 useEffect(()=>{void load()},[]);
 async function save(event:React.FormEvent){event.preventDefault();setBusy(true);try{await request('/'+encodeURIComponent(id),'PUT',{email,role,grants});setId('');setEmail('');setGrants({});await load();}catch(e){setError(String(e));}finally{setBusy(false);}}
 async function disable(member:Member){if(!window.confirm('Disable workspace access for '+member.email+'?'))return;setBusy(true);try{await request('/'+encodeURIComponent(member.id),'DELETE');await load();}catch(e){setError(String(e));}finally{setBusy(false);}}
 return <main style={{padding:24,maxWidth:960}}><h1>Workspace members</h1><p>Manage Siza access for existing identity-provider users. Identity provider membership is still required.</p>{error&&<p role="alert">{error}</p>}<table><thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Action</th></tr></thead><tbody>{members.map(m=><tr key={m.id}><td>{m.email}</td><td>{m.role}</td><td>{m.disabled?'Disabled':'Active'}</td><td><button disabled={busy||m.disabled||m.role==='admin'} onClick={()=>void disable(m)}>Disable</button></td></tr>)}</tbody></table><h2>Provision or replace member permissions</h2><p>Existing grants are replaced by the selections below.</p><form onSubmit={save}><label>Identity subject UUID <input required value={id} onChange={e=>setId(e.target.value)}/></label><label>Email <input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Role <select value={role} onChange={e=>setRole(e.target.value)}><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label><fieldset><legend>Domain grants</legend>{domains.map(d=><label key={d} style={{display:'block'}}>{d} <select value={grants[d]??''} onChange={e=>setGrants(old=>{const next={...old};if(e.target.value)next[d]=e.target.value;else delete next[d];return next;})}><option value="">None</option><option value="read">Read</option><option value="write">Write</option></select></label>)}</fieldset><button disabled={busy||!token}>Save member</button></form></main>;
}
