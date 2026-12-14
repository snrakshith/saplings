import {useState,useEffect} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {Button,Field,Notice,Panel} from '../../components/primitives.tsx';
import type {SizaRecord} from '../../../shared/siza.ts';
type Template={id:string;name:string;createdAt:string};
export function EditorialTemplates({feature,items,refresh}:{feature:'cms'|'content-studio';items:SizaRecord[];refresh:()=>Promise<void>}){
 const {token}=useSession(),{run,busy,error}=useApi(),[rows,setRows]=useState<Template[]>([]),[source,setSource]=useState(''),[name,setName]=useState(''),[draft,setDraft]=useState('');
 const base='/siza/features/'+feature+'/templates';
 useEffect(()=>{setRows([]);setSource('');setName('');setDraft('');},[feature,token]);
 async function load(){const r=await run<{items:Template[]}>(base);if(r)setRows(r.items);}
 const current=items.find(x=>x.id===source);
 return <Panel title="Reusable editorial templates"><p>Capture an immutable revision as a tenant-owned template. New documents start as private drafts.</p>
 <Button disabled={busy} onClick={()=>void load()}>Load templates</Button><Field label="Source document"><select value={source} onChange={e=>setSource(e.target.value)}><option value="">Choose a revision</option>{items.filter(x=>x.state!=='archived').map(x=><option key={x.id} value={x.id}>{x.name} · {x.revision}</option>)}</select></Field><Field label="Template name"><input value={name} onChange={e=>setName(e.target.value)}/></Field>
 <Button disabled={busy||!current||!name} onClick={async()=>{if(current&&await run(base,{name,sourceId:current.id,revision:current.revision})){setName('');await load();}}}>Save immutable template</Button>
 <Field label="New document name"><input value={draft} onChange={e=>setDraft(e.target.value)}/></Field>
 {rows.map(x=><article key={x.id}><strong>{x.name}</strong><span> · {new Date(x.createdAt).toLocaleDateString()}</span><Button disabled={busy||!draft} onClick={async()=>{if(await run(base+'/'+x.id+'/instantiate',{name:draft})){setDraft('');await refresh();}}}>Create draft from template</Button><Button disabled={busy} onClick={async()=>{if(await run(base+'/'+x.id+'/remove',{}))await load();}}>Remove template</Button></article>)}
 {error&&<Notice error>{error}</Notice>}</Panel>;
}
