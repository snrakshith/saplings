import {ReleaseOperations} from './ReleaseOperations.tsx';
import {ProjectPortal} from './ProjectPortal.tsx';
import {ReleaseWorkspace} from './ReleaseWorkspace.tsx';
import {GovernanceWorkspace} from './GovernanceWorkspace.tsx';
import {DeliveryWorkspace} from './DeliveryWorkspace.tsx';
import {ProvisioningWorkspace} from './ProvisioningWorkspace.tsx';
import {DriftWorkspace} from './DriftWorkspace.tsx';
import {CatalogWorkspace} from './CatalogWorkspace.tsx';
import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
import {existingCategories} from '../../../shared/podium.ts';
import {permits} from '../../../shared/identity.ts';
export default function Podium(){
 const {principal}=useSession();const {run,busy,error}=useApi();const allowed=!!principal&&permits(principal.role,'read');
 const [items,setItems]=useState<{id:string;sourceCopied:boolean;provisioningEnabled:boolean}[]>([]);
 const [query,setQuery]=useState(''),[category,setCategory]=useState<string>(existingCategories[0]),[name,setName]=useState(''),[result,setResult]=useState<unknown>();
 return <><ProjectPortal/><ReleaseOperations/><Panel title="Project template catalog"><p>Source categories: {existingCategories.join(', ')}.</p><Field label="Template search"><input value={query} onChange={e=>setQuery(e.target.value)}/></Field><Button disabled={!allowed||busy} onClick={async()=>{const r=await run<{items:typeof items}>('/podium/templates?'+new URLSearchParams({q:query}));if(r)setItems(r.items);}}>Load template catalog</Button>{items.map(item=><article className="module-card" key={item.id}><strong>{item.id}</strong><p>Source available · reviewed local provisioning</p><Button onClick={()=>setCategory(item.id)}>Select template</Button></article>)}<form onSubmit={async e=>{e.preventDefault();setResult(await run('/podium/templates/'+encodeURIComponent(category)+'/validate',{name,foundation:category==='mobile-saas'?'local':'starter'}));}}><Field label="Template category"><select value={category} onChange={e=>setCategory(e.target.value)}>{existingCategories.map(id=><option key={id}>{id}</option>)}</select></Field><Field label="Application name"><input required value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Foundation"><input readOnly value={category==='mobile-saas'?'local':'starter'}/></Field><Button disabled={!allowed||busy}>Validate template parameters</Button><Button type="button" disabled={!allowed||busy} onClick={async()=>setResult(await run('/podium/templates/'+encodeURIComponent(category)+'/preflight'))}>Check original source assets</Button></form><Result value={result}/>{error&&<Notice error>{error}</Notice>}<p>Validate parameters here, then use the generation workspace to create and download an archive.</p></Panel><ProvisioningWorkspace/><CatalogWorkspace/><DriftWorkspace/><DeliveryWorkspace/><GovernanceWorkspace/><ReleaseWorkspace/></>;
}
