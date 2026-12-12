import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import type {DeliveryClient,AltairServiceProfile} from '@saplings/sdk/delivery';
import {Button} from '@saplings/murphi-ui';
import {FormError} from '../../forms/FormError.js';
import {message} from '../../api.js';
export function AltairServiceProfiles({client,canCreate,selected,onSelect}:{client:DeliveryClient;canCreate:boolean;selected:AltairServiceProfile|undefined;onSelect(profile:AltairServiceProfile|undefined):void}){
 const [profiles,setProfiles]=useState<AltairServiceProfile[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 useEffect(()=>{const controller=new AbortController();setError('');setProfiles([]);client.altairServices(controller.signal).then(rows=>{if(!controller.signal.aborted)setProfiles(rows);}).catch(cause=>{if(!controller.signal.aborted)setError(message(cause));});return()=>controller.abort();},[client,version]);
 async function create(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const form=event.currentTarget,data=new FormData(form),str=(key:string)=>String(data.get(key)??'').trim();
  setBusy(true);setError('');
  try{const saved=await client.createAltairService({id:str('id'),name:str('name'),repository:str('repository')});form.reset();onSelect(saved);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 return <section aria-label="Altair service profiles"><h4>Application service registrations</h4><p>Service metadata belongs to the selected project, tenant and environment. This is not a database credential or an access grant.</p><FormError error={error}/>
 <label>Service for next request<select value={selected?.id??''} onChange={e=>onSelect(profiles.find(p=>p.id===e.target.value))}><option value="">Unassigned (project-level resource)</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}</select></label>
 {selected&&<p>Repository: {selected.repository}</p>}
 {canCreate&&<details><summary>Register service</summary><form onSubmit={event=>void create(event)}><fieldset disabled={busy}><label>Service ID<input name="id" required maxLength={40} pattern="[a-z][a-z0-9\\-]{0,39}"/></label><label>Service name<input name="name" required maxLength={100}/></label><label>Repository (owner/repo)<input name="repository" required/></label><Button type="submit">Register service</Button></fieldset></form></details>}
 </section>;
}
