import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import type {DeliveryClient,MobileProjectProfile,MobileProjectProfileInput} from '@saplings/sdk/delivery';
import {Button} from '@saplings/murphi-ui';
import {FormError} from '../../forms/FormError.js';
import {message} from '../../api.js';
export function MobileProjectProfiles({client,canCreate,selected,onSelect}:{client:DeliveryClient;canCreate:boolean;selected:MobileProjectProfile|undefined;onSelect(profile:MobileProjectProfile|undefined):void}){
 const [profiles,setProfiles]=useState<MobileProjectProfile[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,refresh]=useState(0);
 useEffect(()=>{const controller=new AbortController();setError('');client.mobileProfiles(controller.signal).then(rows=>{if(!controller.signal.aborted)setProfiles(rows);}).catch(cause=>{if(!controller.signal.aborted)setError(message(cause));});return()=>controller.abort();},[client,version]);
 async function create(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setError('');
  const form=event.currentTarget,data=new FormData(form),str=(key:string)=>String(data.get(key)??'').trim();
  const profile:MobileProjectProfileInput={id:str('id'),name:str('name'),repository:str('repository'),framework:str('framework')==='bare'?'bare':'expo',...(str('androidApplicationId')?{androidApplicationId:str('androidApplicationId')}:{ }),...(str('iosBundleId')?{iosBundleId:str('iosBundleId')}:{ })};
  try{const saved=await client.createMobileProfile(profile);form.reset();onSelect(saved);refresh(n=>n+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}
 }
 return <section aria-label="Mobile projects"><h4>Mobile projects</h4><p>Profiles belong to the current project, tenant and environment. Profile identity is immutable; use a new ID for a changed application binding.</p><FormError error={error}/>
 <label>Project for next release<select value={selected?.id??''} onChange={e=>onSelect(profiles.find(p=>p.id===e.target.value))}><option value="">Ad hoc release</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}</select></label>
 {selected&&<p>{selected.repository} · {selected.framework} · Android: {selected.androidApplicationId??'not specified'} · iOS: {selected.iosBundleId??'not specified'}</p>}
 {canCreate&&<details><summary>Create mobile project</summary><form onSubmit={event=>void create(event)}><fieldset disabled={busy}>
 <label>Project ID<input name="id" required maxLength={40} pattern="[a-z][a-z0-9\\-]{0,39}"/></label>
 <label>Project name<input name="name" required maxLength={100}/></label>
 <label>Repository (owner/repo)<input name="repository" required/></label>
 <label>Framework<select name="framework"><option value="expo">Expo</option><option value="bare">Bare</option></select></label>
 <label>Android application ID<input name="androidApplicationId" maxLength={150}/></label>
 <label>iOS bundle ID<input name="iosBundleId" maxLength={150}/></label>
 <Button type="submit">Create profile</Button></fieldset></form></details>}
 </section>;
}
