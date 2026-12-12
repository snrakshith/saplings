import {useEffect,useState} from 'react';
import type {FormEvent} from 'react';
import {Button} from '@saplings/murphi-ui';
import type {DeliveryClient,RuntimeOperation,DomainRequest} from '@saplings/sdk/delivery';
import {message} from '../../api.js';
import {FormError} from '../../forms/FormError.js';

export function DatabaseLifecyclePanel({client,database,version,canPrepare,disabled,onPrepare}:{client:DeliveryClient;database:RuntimeOperation;version:number;canPrepare:boolean;disabled:boolean;onPrepare(plan:DomainRequest):void}){
 const [items,setItems]=useState<RuntimeOperation[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const [cursor,setCursor]=useState<string>(),[next,setNext]=useState<string|null>(null),[pages,setPages]=useState<(string|undefined)[]>([]);
 const [kind,setKind]=useState<'all'|'backup'|'restore'|'resize'|'rotate'|'delete'>('all');
 const [backup,setBackup]=useState<string>(),[prepared,setPrepared]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');setItems([]);setNext(null);setBackup(undefined);setPrepared(false);
  client.operationsPage('altair',{resourceId:database.id,...(kind==='all'?{}:{kind}),...(cursor?{cursor}:{})},controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   if(result.operations.some(op=>op.plan.spec.resourceId!==database.id))throw Error('Unexpected database lifecycle response.');
   setItems(result.operations);setNext(result.nextCursor??null);
  }).catch(cause=>{if(!controller.signal.aborted)setError(message(cause));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[client,database.id,version,kind,cursor]);
 const restorable=items.find(op=>op.id===backup&&op.plan.kind==='backup'&&op.status==='succeeded');
 function prepareBackup(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const data=new FormData(event.currentTarget);
  onPrepare({kind:'backup',name:String(data.get('name')),spec:{resourceId:database.id,retentionDays:Number(data.get('retention')),encryptionRef:String(data.get('encryptionRef'))}});setPrepared(true);
 }
 function prepareRestore(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!restorable)return;const data=new FormData(event.currentTarget),targetName=String(data.get('target'));
  onPrepare({kind:'restore',name:targetName,spec:{resourceId:database.id,backupId:restorable.id,targetName}});setPrepared(true);
 }
 return <section aria-label="Database lifecycle"><h5>Database lifecycle and backups</h5>
  <p>Database {database.plan.name}. Historical operations, not a live backup catalog. The server rechecks resource state, backup ownership and independent approval before execution.</p>
  <FormError error={error}/><label>Lifecycle operation<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setCursor(undefined);setPages([]);}}>{['all','backup','restore','resize','rotate','delete'].map(value=><option key={value}>{value}</option>)}</select></label>
  {loading?<p role="status">Loading lifecycle history…</p>:!items.length&&!error?<p>No matching lifecycle operations.</p>:null}
  <table><caption>Scoped database lifecycle journal</caption><thead><tr><th scope="col">Operation</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col">Action</th></tr></thead><tbody>{items.map(op=><tr key={op.id}><td>{op.plan.kind}: {op.plan.name}<div><code>{op.id}</code></div></td><td>{op.status}</td><td>{new Date(op.updatedAt).toLocaleString()}</td><td>{canPrepare&&op.plan.kind==='backup'&&op.status==='succeeded'&&<Button type="button" disabled={disabled} onClick={()=>{setBackup(op.id);setPrepared(false);}}>Choose backup for restore</Button>}</td></tr>)}</tbody></table>
  <nav aria-label="Lifecycle history pages"><Button type="button" disabled={loading||!pages.length} onClick={()=>{setCursor(pages[pages.length-1]);setPages(p=>p.slice(0,-1));}}>Previous lifecycle page</Button><span> Page {pages.length+1} </span><Button type="button" disabled={loading||!next} onClick={()=>{if(next){setPages(p=>[...p,cursor]);setCursor(next);}}}>Next lifecycle page</Button></nav>
  {canPrepare&&<><form onSubmit={prepareBackup}><fieldset disabled={disabled}><legend>Prepare backup proposal</legend><label>Backup name<input name="name" required pattern="[a-z][a-z0-9\\-]{0,39}"/></label><label>Retention days<input name="retention" type="number" min={1} max={90} defaultValue={7} required/></label><label>Encryption reference (not a credential)<input name="encryptionRef" required placeholder="secret:backups/key"/></label><Button type="submit">Prepare backup</Button></fieldset></form>
  {restorable&&<form onSubmit={prepareRestore}><fieldset disabled={disabled}><legend>Prepare restore proposal</legend><p>Selected backup: <code>{restorable.id}</code></p><label>New database name<input name="target" required pattern="[a-z][a-z0-9\\-]{0,39}"/></label><Button type="submit">Prepare restore</Button></fieldset></form>}
  {prepared&&<p role="status">Proposal copied to the operation plan above. Validate and request it separately; no provider action has been dispatched.</p>}</>}
 </section>;
}
