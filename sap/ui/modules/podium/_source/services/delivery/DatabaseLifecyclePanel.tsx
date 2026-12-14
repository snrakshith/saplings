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
 const [action,setAction]=useState<'resize'|'rotate'|'delete'>(database.plan.spec.engine==='kafka'?'rotate':'resize');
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
  onPrepare({kind:'backup',name:String(data.get('name')),spec:{resourceId:database.id,retentionDays:Number(data.get('retention')),encryptionRef:String(data.get('encryptionRef')),...(String(data.get('schedule')??'').trim()?{schedule:String(data.get('schedule')).trim()}:{})}});setPrepared(true);
 }
 function prepareLifecycle(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const data=new FormData(event.currentTarget),name=String(data.get('name')),resourceId=database.id;
  if(action==='resize')onPrepare({kind:action,name,spec:{resourceId,storageGiB:Number(data.get('storageGiB'))}});
  else if(action==='rotate')onPrepare({kind:action,name,spec:{resourceId}});
  else onPrepare({kind:action,name,spec:{resourceId,retainDays:Number(data.get('retainDays'))}});
  setPrepared(true);
 }
 function prepareRestore(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!restorable)return;const data=new FormData(event.currentTarget),targetName=String(data.get('target'));
  onPrepare({kind:'restore',name:targetName,spec:{resourceId:database.id,backupId:restorable.id,targetName,...(String(data.get('pointInTime')??'').trim()?{pointInTime:String(data.get('pointInTime')).trim()}:{})}});setPrepared(true);
 }
 return <section aria-label="Database lifecycle"><h5>Database lifecycle and backups</h5>
  <p>Database {database.plan.name}. Historical operations, not a live backup catalog. The server rechecks resource state, backup ownership and independent approval before execution.</p>
  <FormError error={error}/><label>Lifecycle operation<select value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setCursor(undefined);setPages([]);}}>{['all','backup','restore','resize','rotate','delete'].map(value=><option key={value}>{value}</option>)}</select></label>
  {loading?<p role="status">Loading lifecycle history…</p>:!items.length&&!error?<p>No matching lifecycle operations.</p>:null}
  <table><caption>Scoped database lifecycle journal</caption><thead><tr><th scope="col">Operation</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col">Action</th></tr></thead><tbody>{items.map(op=><tr key={op.id}><td>{op.plan.kind}: {op.plan.name}<div><code>{op.id}</code></div></td><td>{op.status}</td><td>{new Date(op.updatedAt).toLocaleString()}</td><td>{canPrepare&&op.plan.kind==='backup'&&op.status==='succeeded'&&<Button type="button" disabled={disabled} onClick={()=>{setBackup(op.id);setPrepared(false);}}>Choose backup for restore</Button>}</td></tr>)}</tbody></table>
  <nav aria-label="Lifecycle history pages"><Button type="button" disabled={loading||!pages.length} onClick={()=>{setCursor(pages[pages.length-1]);setPages(p=>p.slice(0,-1));}}>Previous lifecycle page</Button><span> Page {pages.length+1} </span><Button type="button" disabled={loading||!next} onClick={()=>{if(next){setPages(p=>[...p,cursor]);setCursor(next);}}}>Next lifecycle page</Button></nav>
  {canPrepare&&<><form onSubmit={prepareBackup}><fieldset disabled={disabled}><legend>Prepare backup proposal</legend><label>Backup name<input name="name" required pattern="[a-z][a-z0-9\\-]{0,39}"/></label><label>Retention days<input name="retention" type="number" min={1} max={90} defaultValue={7} required/></label><label>Encryption reference (not a credential)<input name="encryptionRef" required placeholder="secret:backups/key"/></label><label>Snapshot schedule (optional, five-field UTC cron)<input name="schedule" placeholder="0 2 * * *"/></label><Button type="submit">Prepare backup</Button></fieldset></form>
  {restorable&&<form onSubmit={prepareRestore}><fieldset disabled={disabled}><legend>Prepare restore proposal</legend><p>Selected backup: <code>{restorable.id}</code></p><label>New database name<input name="target" required pattern="[a-z][a-z0-9\\-]{0,39}"/></label><label>Point in time (optional UTC timestamp)<input name="pointInTime" placeholder="2026-12-12T08:00:00Z"/></label><Button type="submit">Prepare restore</Button></fieldset></form>}
  {canPrepare&&<form onSubmit={prepareLifecycle}><fieldset disabled={disabled}><legend>Prepare database lifecycle proposal</legend><label>Action<select aria-label="Action" value={action} onChange={e=>setAction(e.target.value as typeof action)}>{database.plan.spec.engine!=='kafka'&&<option value="resize">Resize storage</option>}<option value="rotate">Rotate credentials</option><option value="delete">Delete with retention</option></select></label><label>Operation name<input name="name" required pattern="[a-z][a-z0-9\\-]{0,39}"/></label>{action==='resize'&&<label>Requested storage GiB<input name="storageGiB" type="number" min={Number(database.plan.spec.storageGiB??1)} max={200} defaultValue={Number(database.plan.spec.storageGiB??10)} required/></label>}{action==='delete'&&<><p>Deletion requires independent approval; retention and execution are provider-dependent.</p><label>Retention days<input name="retainDays" type="number" min={7} max={90} defaultValue={7} required/></label><label><input type="checkbox" required/> I intend to prepare a deletion proposal</label></>}{(action!=='resize'||database.plan.spec.engine!=='kafka')&&<Button type="submit">Prepare lifecycle operation</Button>}</fieldset></form>}
  {prepared&&<p role="status">Proposal copied to the operation plan above. Validate and request it separately; no provider action has been dispatched.</p>}</>}
 </section>;
}
