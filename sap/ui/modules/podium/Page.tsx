import {CatalogWorkspace} from './CatalogWorkspace.tsx';
import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Notice,Panel} from '../../components/primitives.tsx';
import {existingCategories} from '../../../shared/podium.ts';
export default function Podium(){
 const {token}=useSession();const {run,busy,error}=useApi();const [items,setItems]=useState<{id:string;sourceCopied:boolean;provisioningEnabled:boolean}[]>([]);
 return <><Panel title="Project template catalog"><p>Source categories: {existingCategories.join(', ')}.</p><Button disabled={!token||busy} onClick={async()=>{const r=await run<{items:typeof items}>('/podium/templates');if(r)setItems(r.items);}}>Load template catalog</Button>{items.map(item=><article className="module-card" key={item.id}><strong>{item.id}</strong><p>Source copied · provisioning not enabled</p></article>)}{error&&<Notice error>{error}</Notice>}<p>Infrastructure provisioning remains a separate integration.</p></Panel><CatalogWorkspace/></>;
}
