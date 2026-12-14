import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
import type {SizaRecord} from '../../../shared/siza.ts';
export function EditorialOrganization({feature,items}:{feature:'cms'|'content-studio';items:SizaRecord[]}){
 const {run,busy,error}=useApi(),[ids,setIds]=useState<string[]>([]),[folder,setFolder]=useState(''),[tags,setTags]=useState(''),[result,setResult]=useState<unknown>();const base='/siza/features/'+feature;
 return <Panel title="Editorial organization and operations"><p>Group records without changing published content or its revision.</p>{items.filter(x=>x.state!=='archived').map(x=><label key={x.id}><input type="checkbox" checked={ids.includes(x.id)} onChange={e=>setIds(old=>e.target.checked?[...old,x.id]:old.filter(id=>id!==x.id))}/>{x.name}</label>)}<Field label="Editorial folder"><input value={folder} onChange={e=>setFolder(e.target.value)}/></Field><Field label="Editorial tags (comma separated)"><input value={tags} onChange={e=>setTags(e.target.value)}/></Field><Button disabled={busy||!ids.length||ids.length>50} onClick={async()=>{if(await run(base+'/editorial-organization',{ids,folder,tags:tags.split(',').map(x=>x.trim()).filter(Boolean)}))setResult(await run(base+'/editorial-report'));}}>Organize selected records</Button><Button disabled={busy} onClick={async()=>setResult(await run(base+'/editorial-report'))}>Load editorial operations report</Button>{error&&<Notice error>{error}</Notice>}<Result value={result}/></Panel>;
}
