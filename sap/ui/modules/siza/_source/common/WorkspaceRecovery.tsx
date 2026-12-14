import {useEffect,useState} from 'react';
const sources=[['Business Suite','/business-suite'],['LMS','/lms'],['CMS','/content-studio'],['Forms','/typeform']] as const;
type Dead={id:string;type?:string;event_type?:string;resource?:string;attempts:number};
export default function WorkspaceRecovery(){
 const [rows,setRows]=useState<Record<string,Dead[]>>({}),[errors,setErrors]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false);
 const token=sessionStorage.getItem('sapling_token')||'';
 async function call(prefix:string,path='',method='GET'){
  const headers:Record<string,string>={Authorization:'Bearer '+token};
  if(prefix==='/lms'&&method==='POST'){const r=await fetch('/lms/api/auth/csrf',{credentials:'include'});if(!r.ok)throw Error('CSRF unavailable');headers['X-CSRF-Token']=(await r.json()).csrfToken;}
  const r=await fetch(prefix+'/api/workspace/outbox'+path,{method,headers,credentials:'include'});if(!r.ok)throw Error('Request denied or unavailable: '+r.status);return r.json();
 }
 async function load(){setBusy(true);await Promise.all(sources.map(async([name,prefix])=>{try{const list=await call(prefix);setRows(v=>({...v,[name]:list}));setErrors(v=>({...v,[name]:''}));}catch(e){setRows(v=>({...v,[name]:[]}));setErrors(v=>({...v,[name]:String(e)}));}}));setBusy(false);}
 useEffect(()=>{if(token)void load();},[token]);
 async function replay(name:string,prefix:string,id:string){setBusy(true);try{await call(prefix,'/'+encodeURIComponent(id)+'/replay','POST');await load();}catch(e){setErrors(v=>({...v,[name]:String(e)}));setBusy(false);}}
 return <main style={{padding:24}}><h1>Workspace event recovery</h1><p>Administrator-only dead-letter inventory. Replay keeps the original event identifier.</p><button disabled={!token||busy} onClick={()=>void load()}>Refresh</button>{sources.map(([name,prefix])=><section key={name}><h2>{name}</h2>{errors[name]?<p role="alert">{errors[name]}</p>:!(rows[name]?.length)?<p>No exhausted events returned.</p>:rows[name].map(e=><p key={e.id}>{e.type??e.event_type??e.resource} · {e.id} · {e.attempts} attempts <button disabled={busy} onClick={()=>void replay(name,prefix,e.id)}>Replay</button></p>)}</section>)}</main>;
}
