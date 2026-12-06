import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { customerApi } from '../customer-api.js';

type Row = Record<string, unknown>;
type Page = {items: Row[]; nextCursor?: string};
const views = ['members','subscriptions','invoices','integrations'] as const;
export function CustomerRuntimePanel({api,busy,run}: {api:ReturnType<typeof customerApi>;busy:boolean;run:(action:()=>Promise<void>)=>Promise<void>}) {
  const [view,setView] = useState<typeof views[number]>('members');
  const [page,setPage] = useState<Page>();
  const [email,setEmail] = useState('');
  const [invite,setInvite] = useState('');
  const [plan,setPlan] = useState('');
  const [quote,setQuote] = useState<Row>();
  const [notice,setNotice] = useState('');
  async function load(next=view,cursor?:string) {
    setPage(await api<Page>('/runtime/'+next+(cursor?'?after='+encodeURIComponent(cursor):'')));
  }
  return <section><h2>Customer application management</h2>
    <p>Access depends on the verified application identity and its current permissions.</p>
    {views.map(v=><Button key={v} type="button" disabled={busy} onClick={()=>void run(async()=>{
      setView(v);setPage(undefined);setQuote(undefined);setInvite('');setNotice('');await load(v);
    })}>{v}</Button>)}
    {page && <>
      {view==='members' && <form onSubmit={event=>{event.preventDefault();void run(async()=>{
        const result=await api<{secret?:string;replayed?:boolean}>('/runtime/invite',{email,role:'member'});
        setInvite(result.secret??'');setNotice(result.replayed?'Invitation already issued; original secret cannot be recovered.':'Invitation created. Share the one-time code securely.');setEmail('');
      });}}>
        <label className="field">Invite member email<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <Button type="submit" disabled={busy}>Create invitation</Button>
        {invite && <p><code>{invite}</code> <Button type="button" onClick={()=>setInvite('')}>Hide code</Button></p>}
      </form>}
      {view==='subscriptions' && <label className="field">Target plan ID<input maxLength={200} value={plan} onChange={e=>{setPlan(e.target.value);setQuote(undefined);}}/></label>}
      {page.items.length===0 && <p>No visible records on this page.</p>}
      {page.items.map(row=><section key={String(row.id)}>
        <dl>{Object.entries(row).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v===null?'—':typeof v==='object'?JSON.stringify(v):String(v)}</dd></div>)}</dl>
        {view==='members' && row.status==='active' && row.role==='member' && <Button type="button" disabled={busy} onClick={()=>{
          if(window.confirm('Revoke this membership?'))void run(async()=>{await api('/runtime/revoke',{id:row.id,revision:row.revision??0});await load();});
        }}>Revoke membership</Button>}
        {view==='subscriptions' && row.status==='active' && <Button type="button" disabled={busy||!plan.trim()} onClick={()=>void run(async()=>setQuote(await api<Row>('/runtime/quote',{subscriptionId:row.id,planId:plan.trim()})))}>Request quote</Button>}
        {view==='invoices' && <Button type="button" disabled={busy} onClick={()=>void run(async()=>{
          const result=await api<{filename:string;base64:string}>('/runtime/invoice-download',{id:row.id});
          const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
          const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
          const link=document.createElement('a');link.href=url;link.download=result.filename;link.click();URL.revokeObjectURL(url);
        })}>Download invoice</Button>}
        {view==='integrations' && <Button type="button" disabled={busy} onClick={()=>void run(async()=>{
          await api('/runtime/integration-update',{id:row.id,revision:row.revision??0,enabled:row.enabled!==true});await load();
        })}>{row.enabled===true?'Disable':'Enable'}</Button>}
      </section>)}
      {quote && view==='subscriptions' && <section><h3>Plan change quote</h3><pre>{JSON.stringify(quote,null,2)}</pre>
        <Button type="button" disabled={busy} onClick={()=>void run(async()=>{
          await api('/runtime/subscription-change',{subscriptionId:quote.subscriptionId,planId:quote.planId,effectiveAt:quote.effectiveAt,fingerprint:quote.fingerprint});
          setQuote(undefined);setNotice('Change request submitted for review. No billing change or charge has been applied.');
        })}>Submit change request</Button></section>}
      {page.nextCursor && <Button type="button" disabled={busy} onClick={()=>void run(()=>load(view,page.nextCursor))}>Next page</Button>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
