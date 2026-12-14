import {EntitlementWorkspace} from './EntitlementWorkspace.tsx';
import {SpecialtyWorkspace} from './SpecialtyWorkspace.tsx';
import { useState } from 'react';
import {SupportActions} from './SupportActions.tsx';
import {SupportQueues} from './SupportQueues.tsx';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { businessInput, businessTransitions, isBusinessAdmin, businessEditable } from '../../../shared/business.ts';
import type { BusinessResource, BusinessRecord } from '../../../shared/business.ts';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';

interface Entry { id: BusinessResource; capability: string; application: string; fields: string; writable: boolean }
export function BusinessWorkspace() {
  const { principal, token } = useSession();
  const { run, busy, error } = useApi();
  const [catalog, setCatalog] = useState<Entry[]>([]);
  const [resource, setResource] = useState<BusinessResource>('contacts');
  const [items, setItems] = useState<BusinessRecord[]>([]);
  const [name, setName] = useState('');
  const [data, setData] = useState('{}');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<BusinessRecord | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const [amount, setAmount] = useState('0');
  const [currency, setCurrency] = useState('INR');
  const [ticketMessage,setTicketMessage]=useState(''),[internal,setInternal]=useState(false),[tags,setTags]=useState(''),[priority,setPriority]=useState('high');
  const [requestId, setRequestId] = useState('');
  const definition = catalog.find(x => x.id === resource);
  const base = '/siza/business/' + resource;
  const admin = !!principal && isBusinessAdmin(principal);
  async function refresh() {
    const response = await run<{ items: BusinessRecord[] }>(base + '?' + new URLSearchParams({ q: query }));
    if (response) setItems(response.items);
  }
  async function loadCatalog() {
    const response = await run<{ items: Entry[] }>('/siza/business/catalog');
    if (response) {
      setCatalog(response.items);
      if (!response.items.some(x => x.id === resource) && response.items.length) setResource(response.items[0].id);
      setItems([]); setEditing(null); setResult(null);
    }
  }
  async function save() {
    setMessage('');
    let input; try { input = businessInput(resource, { name, data: JSON.parse(data) }); } catch { input = null; }
    if (!input) { setMessage('Invalid resource data. Check required fields and types.'); return; }
    const response = editing ? await run(base + '/' + editing.id + '/change', { revision: editing.revision, input }) : await run(base, input);
    if (response) { setEditing(null); setName(''); setData('{}'); await refresh(); }
  }
  function selectResource(id: BusinessResource) { setResource(id); setEditing(null); setItems([]); setName(''); setData('{}'); setResult(null); setMessage(''); }
  async function convert(item: BusinessRecord) {
    const id = requestId || crypto.randomUUID(); setRequestId(id);
    const response = await run('/siza/business/crm/leads/' + item.id + '/convert', { requestId: id, name: item.name + ' opportunity', amountMinor: Number(amount), currency });
    if (response) { setRequestId(''); setResult(response); await refresh(); }
  }
  return <><Panel title="Business Suite">
    <p>105 native resource definitions across 23 capabilities. Access is limited by domain grants, ownership and tenant membership. Financial and advertising records are local bookkeeping and simulation, not external transactions.</p>
    <Button disabled={!token || busy} onClick={() => void loadCatalog()}>Load available applications</Button>
    {(admin||principal?.businessGrants?.PeopleOS)&&<Button disabled={!token||busy} onClick={async()=>setResult(await run('/siza/business/hrms/directory'))}>Redacted employee directory</Button>}
    {catalog.length > 0 && <><Field label="Business resource"><select value={resource} onChange={e => selectResource(e.target.value as BusinessResource)}>{catalog.map(x => <option key={x.id} value={x.id}>{x.application} / {x.capability} / {x.id.replaceAll('_',' ')}</option>)}</select></Field>
      <p>Fields: {definition?.fields}</p>
      <Field label="Search records"><input value={query} onChange={e => setQuery(e.target.value)} /></Field>
      <div className="actions"><Button disabled={busy} onClick={() => void refresh()}>List records</Button><Button disabled={busy} onClick={async () => setResult(await run(base + '/report'))}>State report</Button>{admin && <Button disabled={busy} onClick={async () => setResult(await run(base + '/export'))}>Export JSON</Button>}{resource === 'opportunities' && <Button disabled={busy} onClick={async () => setResult(await run('/siza/business/crm/forecast'))}>CRM forecast</Button>}</div>
      {definition?.writable && <form onSubmit={e => { e.preventDefault(); void save(); }}>
        <Field label="Business record name"><input required value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Business record data (JSON)"><textarea value={data} onChange={e => setData(e.target.value)} /></Field>
        <Button disabled={busy}>{editing ? 'Save business record' : 'Create business record'}</Button>
        {editing && <Button type="button" onClick={() => { setEditing(null); setName(''); setData('{}'); }}>Cancel</Button>}
      </form>}
      {resource === 'leads' && definition?.writable && <><Field label="Opportunity amount in minor units"><input type="number" min={0} value={amount} onChange={e => setAmount(e.target.value)} /></Field><Field label="Currency"><input maxLength={3} value={currency} onChange={e => setCurrency(e.target.value)} /></Field></>}
      {resource==='coverage_requirements'&&<Button disabled={busy} onClick={async()=>setResult(await run('/siza/business/wfm/coverage'))}>Coverage report</Button>}
      {resource==='leave_requests'&&<Button disabled={busy} onClick={async()=>setResult(await run('/siza/business/hrms/leave-summary'))}>Leave summary</Button>}
      {resource==='tickets'&&<SupportQueues admin={admin}/>}
      {resource==='tickets'&&definition?.writable&&<><Field label="Ticket message or escalation reason"><textarea value={ticketMessage} onChange={e=>setTicketMessage(e.target.value)}/></Field><Field label="Internal note"><input type="checkbox" checked={internal} onChange={e=>setInternal(e.target.checked)}/></Field><Field label="Ticket tags (comma-separated)"><input value={tags} onChange={e=>setTags(e.target.value)}/></Field><Field label="Escalation priority"><select value={priority} onChange={e=>setPriority(e.target.value)}><option>high</option><option>urgent</option></select></Field></>}
      {items.map(item => <article className="module-card" key={item.id}><strong>{item.name}</strong><span>{item.state} · {item.id} · revision {item.revision}</span><Result value={item.data}/>
        <div className="actions">{definition?.writable && <><Button disabled={busy || !businessEditable(resource,item.state)} onClick={() => { setEditing(item); setName(item.name); setData(JSON.stringify(item.data,null,2)); }}>Edit</Button>
          {businessTransitions(resource,item.state,admin).map(state => <Button key={state} disabled={busy} onClick={async () => { if (await run(base + '/' + item.id + '/change', { revision: item.revision, state })) await refresh(); }}>{state}</Button>)}
          {resource === 'leads' && item.state === 'qualified' && <Button disabled={busy} onClick={() => void convert(item)}>Convert to opportunity</Button>}</>}
          {resource==='invoices'&&<><Button disabled={busy} onClick={async()=>setResult(await run('/siza/business/finance/invoices/'+item.id+'/balance'))}>Payment reconciliation</Button>{admin&&item.state==='active'&&<Button disabled={busy} onClick={async()=>{const result=await run('/siza/business/finance/invoices/'+item.id+'/settle',{revision:item.revision});if(result){setResult(result);await refresh();}}}>Settle fully paid invoice</Button>}</>}
          {resource==='proposals'&&admin&&item.state==='approved'&&<Button disabled={busy} onClick={async()=>{const r=await run('/siza/business/presales/proposals/'+item.id+'/handoff',{});if(r){setResult(r);await refresh();}}}>Commercial handoff</Button>}
          {resource==='tickets'&&<><Button disabled={busy} onClick={async()=>setResult(await run('/siza/support/tickets/'+item.id))}>Ticket conversation</Button>{definition?.writable&&<><Button disabled={busy||!ticketMessage.trim()||item.state==='closed'} onClick={async()=>{if(await run('/siza/support/tickets/'+item.id+'/messages',{body:ticketMessage,internal})){setTicketMessage('');setResult(await run('/siza/support/tickets/'+item.id));}}}>Add message</Button><Button disabled={busy} onClick={async()=>setResult(await run('/siza/support/tickets/'+item.id+'/tags',{tags:tags.split(',').map(x=>x.trim()).filter(Boolean)}))}>Save tags</Button><Button disabled={busy||!ticketMessage.trim()} onClick={async()=>{if(await run('/siza/support/tickets/'+item.id+'/escalate',{priority,reason:ticketMessage}))await refresh();}}>Escalate</Button></>}</>}
          {resource === 'campaigns' && <Button disabled={busy} onClick={async () => setResult(await run(base + '/' + item.id + '/measurements'))}>Campaign report</Button>}
        </div>{resource==='tickets'&&<SupportActions ticket={item} writable={!!definition?.writable} admin={admin} refresh={refresh}/>}</article>)}
    </>}
    {(message || error) && <Notice error>{message || error}</Notice>}<Result value={result}/>
  </Panel><SpecialtyWorkspace/><EntitlementWorkspace/></>;
}
