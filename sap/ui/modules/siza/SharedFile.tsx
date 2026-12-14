import {useState} from 'react';
import {Button,Notice,Panel} from '../../components/primitives.tsx';
export default function SharedFile(){
 const [token]=useState(()=>location.hash.slice(1));const [busy,setBusy]=useState(false),[error,setError]=useState('');
 return <main className="main"><Panel title="Shared Vaulta file"><p>This link grants read-only access to a single file until expiry or revocation.</p><Button disabled={busy||!token} onClick={async()=>{
 setBusy(true);setError('');
 try{const response=await fetch('/api/public/siza/vaulta/download',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});if(!response.ok)throw Error('This link is unavailable.');const data=await response.json() as {name:string;base64:string;size:number;sha256:string};const bytes=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');if(bytes.length!==data.size||digest!==data.sha256)throw Error('Download failed integrity verification.');const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=data.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setError(e instanceof Error?e.message:'Download failed');}finally{setBusy(false);}
 }}>Download shared file</Button>{error&&<Notice error>{error}</Notice>}</Panel></main>;
}
