import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { WebsiteHistory, WebsiteInventory, WebsitePreview, WebsiteRelease, WebsiteStatus } from '../../../shared/website-delivery.js';
import type {DeliveryClient} from '@saplings/sdk/delivery';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function WebsiteWorkspace({api,client,environment}: {api: ReturnType<typeof consoleApi>;client:DeliveryClient;environment:string}) {
  const [inventory,setInventory] = useState<WebsiteInventory>();
  const [status,setStatus]=useState<WebsiteStatus|'all'>('all'),[cursor,setCursor]=useState<string>(),[pages,setPages]=useState<(string|undefined)[]>([]),[loading,setLoading]=useState(true);
  const [history,setHistory] = useState<WebsiteHistory>();
  const [releaseDetail,setReleaseDetail]=useState<WebsiteRelease>();
  const [selectedRelease,setSelectedRelease]=useState('');
  const [releaseLookup,setReleaseLookup]=useState('');
  const [timelineError,setTimelineError]=useState('');
  const [previewState,setPreviewState]=useState<WebsitePreview>();
  const [role,setRole] = useState('');
  const [actor,setActor] = useState('');
  const [repo,setRepo] = useState('');
  const [commit,setCommit] = useState('');
  const [framework,setFramework] = useState('vite');
  const [preview,setPreview] = useState('');
  const [domain,setDomain] = useState('');
  const [domainFilter,setDomainFilter]=useState<'all'|'pending'|'verified'>('all');
  const [root,setRoot] = useState('.');
  const [variables,setVariables]=useState('{}');
  const [output,setOutput] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [version,refresh] = useState(0);
  const [idem,setIdem] = useState(() => crypto.randomUUID());
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);setInventory(undefined);setError('');
    Promise.all([client.websitesPage({...(status==='all'?{}:{status}),...(cursor?{cursor}:{})},controller.signal),api<{id:string;role:string}>('/session','GET',undefined,undefined,undefined,controller.signal)]).then(([result,session])=>{
      if(!controller.signal.aborted){setInventory(result);setRole(session.role);setActor(session.id);}
    }).catch((cause:unknown)=>{if(!controller.signal.aborted)setError(message(cause));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[api,client,version,status,cursor]);
  async function submit() {
    setBusy(true);setError('');
    try {
      await client.requestWebsite({repository:repo,commit,framework,root,...(output?{output}:{}),preview:preview||null,variables:framework==='static'?{}:JSON.parse(variables)},idem);
      setIdem(crypto.randomUUID());refresh(v=>v+1);
    } catch(cause){setError(message(cause));} finally{setBusy(false);}
  }
  useEffect(()=>{
    setHistory(undefined);setReleaseDetail(undefined);setTimelineError('');
    if(!selectedRelease)return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function poll(){
      try{
        const release=await client.websiteRelease(selectedRelease,controller.signal);
        const timeline=await client.websiteHistory(selectedRelease,controller.signal);
        if(controller.signal.aborted)return;
        if(release.id!==selectedRelease||timeline.releaseId!==selectedRelease)throw Error('Unexpected release response.');
        setReleaseDetail(release);setHistory(timeline);setTimelineError('');
        if(release.status==='ready'||release.status==='dead')return;
      }catch(cause){if(controller.signal.aborted)return;setHistory(undefined);setReleaseDetail(undefined);setTimelineError(message(cause));return;}
      timer=setTimeout(()=>void poll(),5000);
    }
    void poll();return()=>{controller.abort();if(timer!==undefined)clearTimeout(timer);};
  },[client,selectedRelease,version]);
  function loadHistory(id:string){setHistory(undefined);setReleaseDetail(undefined);setTimelineError('');if(id.trim()===selectedRelease)refresh(v=>v+1);else setSelectedRelease(id.trim());}
  async function loadPreview(value:string){
    setBusy(true);setError('');setPreviewState(undefined);
    try{setPreviewState(await client.previewState(value));}catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  async function selectPreview(id:string,value:WebsitePreview){
    if(!window.confirm('Select verified preview release '+id+' at revision '+value.revision+'?'))return;
    setBusy(true);setError('');
    try{const result=await client.selectWebsite(id,value.revision);if(!('preview' in result)||result.preview!==value.preview)throw Error('Unexpected preview response.');setPreviewState(result);refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  async function retirePreview(value:WebsitePreview){
    if(!window.confirm('Permanently retire '+value.preview+'? This disables its origin and cancels outstanding builds.'))return;
    setBusy(true);setError('');
    try{setPreviewState(await client.retirePreview(value.preview));refresh(v=>v+1);}catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  async function select(id:string) {
    if(!inventory)return;
    if(!window.confirm('Select verified release '+id+' at target revision '+inventory.target.revision+'? This changes the origin selection, not CDN or DNS.'))return;
    setBusy(true);setError('');
    try{await client.selectWebsite(id,inventory.target.revision);refresh(v=>v+1);}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  async function approve(id:string) {
    setBusy(true);setError('');
    try{await client.approveWebsite(id);refresh(v=>v+1);}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  async function domainAction(value:string,verify:boolean) {
    setBusy(true);setError('');
    try{await (verify?client.verifyDomain(value):client.requestDomain(value));setDomain('');refresh(v=>v+1);}
    catch(cause){setError(message(cause));}finally{setBusy(false);}
  }
  return <section className="panel"><h2>Static website release requests</h2>
    <p>Requests and approvals are durable. Hosting depends on a configured authorized worker and provider; queued does not mean deployed.</p>
    <FormError error={error}/>
    {['admin','editor'].includes(role)&&<form onSubmit={e=>{e.preventDefault();void submit();}}>
      <label>GitHub repository<input required value={repo} placeholder="owner/repository" onChange={e=>setRepo(e.target.value)}/></label>
      <label>Commit SHA<input required pattern="[a-f0-9]{40}" value={commit} onChange={e=>setCommit(e.target.value)}/></label>
      <label>Static framework<select value={framework} onChange={e=>setFramework(e.target.value)}><option value="vite">Vite</option><option value="astro">Astro static</option><option value="static">Static HTML</option></select></label>
      <label>Repository root<input required value={root} onChange={e=>setRoot(e.target.value)}/></label>
      <label>Output directory<input value={output} placeholder={framework==='static'?'.':'dist'} onChange={e=>setOutput(e.target.value)}/></label>
      {environment!=='production'&&<label>Preview (optional)<input value={preview} placeholder="pr-123" onChange={e=>setPreview(e.target.value)}/></label>}
      {framework!=='static'&&<label>Public build variables (JSON; VITE_PUBLIC_ or PUBLIC_ keys)<textarea value={variables} onChange={e=>setVariables(e.target.value)}/><small>These values may be published to visitors. Never enter credentials.</small></label>}
      <Button type="submit" disabled={busy}>Request release</Button>
    </form>}
    <Button type="button" disabled={busy} onClick={()=>refresh(v=>v+1)}>Refresh history</Button>
    {inventory&&<p>Selected origin release: {inventory.target.releaseId??'None'} · revision {inventory.target.revision}. This selection changes the opt-in origin only; CDN and DNS are not activated by this action.</p>}
    <form onSubmit={e=>{e.preventDefault();loadHistory(releaseLookup);}}><label>Find release by ID<input required value={releaseLookup} onChange={e=>setReleaseLookup(e.target.value)} pattern="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"/></label><Button type="submit">Find release</Button></form>
    <label>Release status<select value={status} onChange={e=>{setStatus(e.target.value as typeof status);setCursor(undefined);setPages([]);}}>{['all','awaiting-approval','queued','running','ready','dead'].map(value=><option key={value}>{value}</option>)}</select></label>
    {inventory&&!inventory.releases.length&&<p>No matching releases.</p>}
    {inventory ? <ul>{inventory.releases.map(r=><li key={r.id}><strong>{r.plan.repository}</strong> · {r.plan.commit.slice(0,12)} · {r.status}{r.plan.preview?' · '+r.plan.preview:''}
      <Button type="button" disabled={busy} onClick={()=>void loadHistory(r.id)}>Release timeline</Button>
      {r.plan.preview&&<Button type="button" disabled={busy} onClick={()=>void loadPreview(r.plan.preview!)}>Preview deployment</Button>}
      {r.status==='ready'&&!r.plan.preview&&r.requestedBy!==actor&&inventory.target.releaseId!==r.id&&['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void select(r.id)}>Select origin release / rollback</Button>}
      {r.status==='awaiting-approval'&&r.requestedBy!==actor&&['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void approve(r.id)}>Approve release</Button>}</li>)}</ul>:loading?<p role="status">Loading release history…</p>:null}
    <nav aria-label="Website release pages"><Button type="button" disabled={busy||loading||!pages.length} onClick={()=>{setCursor(pages[pages.length-1]);setPages(p=>p.slice(0,-1));}}>Previous release page</Button><span> Page {pages.length+1} </span><Button type="button" disabled={busy||loading||!inventory?.nextCursor} onClick={()=>{if(inventory?.nextCursor){setPages(p=>[...p,cursor]);setCursor(inventory.nextCursor);}}}>Next release page</Button></nav>
    {selectedRelease&&<section aria-label="Release detail controls"><FormError error={timelineError}/>{!releaseDetail&&!timelineError&&<p role="status">Loading release details…</p>}{releaseDetail&&releaseDetail.id===selectedRelease&&<><h3>Release details</h3><dl><dt>Repository</dt><dd>{releaseDetail.plan.repository}</dd><dt>Commit</dt><dd><code>{releaseDetail.plan.commit}</code></dd><dt>Framework</dt><dd>{releaseDetail.plan.framework}</dd><dt>Status</dt><dd>{releaseDetail.status}</dd><dt>Attempts</dt><dd>{releaseDetail.attempts}</dd><dt>Requested</dt><dd>{new Date(releaseDetail.createdAt).toLocaleString()}</dd><dt>Verified artifact files</dt><dd>{releaseDetail.manifest?.files.length??'Not available'}</dd></dl>{inventory&&releaseDetail.status==='ready'&&!releaseDetail.plan.preview&&releaseDetail.requestedBy!==actor&&inventory.target.releaseId!==releaseDetail.id&&['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void select(releaseDetail.id)}>Select this verified origin release / rollback</Button>}{releaseDetail.plan.preview&&<Button type="button" disabled={busy} onClick={()=>void loadPreview(releaseDetail.plan.preview!)}>View preview target</Button>}<p>Structured logs refresh every five seconds while the release is pending; terminal releases stop polling. Raw compiler output is not exposed.</p></>}<Button type="button" onClick={()=>refresh(v=>v+1)}>Refresh release</Button><Button type="button" onClick={()=>{setSelectedRelease('');setHistory(undefined);setReleaseDetail(undefined);}}>Close release details</Button></section>}
    {history&&history.releaseId===selectedRelease&&<section aria-label="Release timeline"><h3>Release timeline</h3><p><code>{history.releaseId}</code></p><p>Last 100 recorded status transitions; older releases may not have historical events.</p><ol>{history.events.map(e=><li key={e.sequence}>{new Date(e.at).toLocaleString()} · {e.status} · attempt {e.attempt}</li>)}</ol>{history.buildLogs.length>0&&<><h4>Build stage logs</h4><p>Structured lifecycle events; raw compiler output is not retained.</p><ol>{history.buildLogs.map(l=><li key={l.sequence}>{new Date(l.at).toLocaleString()} · attempt {l.attempt} · {l.stage}</li>)}</ol></>}{!!history.diagnostics?.length&&<><h4>Build diagnostics</h4><p>Fixed diagnostic codes, without compiler stdout or credentials.</p><ol>{history.diagnostics.map(d=><li key={d.sequence}>{new Date(d.at).toLocaleString()} · attempt {d.attempt} · {d.code}</li>)}</ol></>}{history.promotions.length>0&&<><h4>Target selection history (metadata only)</h4><ul>{history.promotions.map(e=><li key={e.revision}>Revision {e.revision} · {new Date(e.at).toLocaleString()}</li>)}</ul></>}</section>}
    {previewState&&<section aria-label="Preview deployment"><h3>Preview {previewState.preview}</h3><p>{previewState.retired?'Permanently retired':previewState.suspended?'Closed — origin suspended':previewState.requiresSelection?'Reopened — select a verified release':previewState.releaseId?'Selected release '+previewState.releaseId:'No selected release'} · revision {previewState.revision}</p><p>Only the configured preview origin serves the selected release. DNS and TLS require separate provisioning.</p>
    {!previewState.retired&&!previewState.suspended&&['admin','operator'].includes(role)&&<><ul>{inventory?.releases.filter(r=>r.plan.preview===previewState.preview&&r.status==='ready'&&r.requestedBy!==actor&&r.id!==previewState.releaseId).map(r=><li key={r.id}>{r.plan.commit.slice(0,12)} <Button type="button" disabled={busy} onClick={()=>void selectPreview(r.id,previewState)}>Select preview release</Button></li>)}</ul>{releaseDetail?.plan.preview===previewState.preview&&releaseDetail.status==='ready'&&releaseDetail.requestedBy!==actor&&releaseDetail.id!==previewState.releaseId&&!inventory?.releases.some(r=>r.id===releaseDetail.id)&&<Button type="button" disabled={busy} onClick={()=>void selectPreview(releaseDetail.id,previewState)}>Select inspected preview release</Button>}<Button type="button" disabled={busy} onClick={()=>void retirePreview(previewState)}>Retire preview</Button></>}
    <Button type="button" onClick={()=>setPreviewState(undefined)}>Close preview details</Button></section>}
    <h3>Custom domain ownership</h3>
    <p>Verified DNS ownership does not configure routing or TLS.</p>
    {['admin','editor'].includes(role)&&<form onSubmit={e=>{e.preventDefault();void domainAction(domain,false);}}>
      <label>Custom domain<input required value={domain} placeholder="site.example.org" onChange={e=>setDomain(e.target.value)}/></label>
      <Button type="submit" disabled={busy}>Request domain proof</Button>
    </form>}
    <label>Filter domains<select value={domainFilter} onChange={e=>setDomainFilter(e.target.value as typeof domainFilter)}><option value="all">All domains</option><option value="pending">Pending DNS proof</option><option value="verified">Verified ownership</option></select></label>
    {inventory&&!inventory.domains.filter(d=>domainFilter==='all'||d.status===domainFilter).length&&<p>No matching domains.</p>}
    {inventory?.domains.filter(d=>domainFilter==='all'||d.status===domainFilter).map(d=><section key={d.domain} aria-label={'Domain '+d.domain}><h4>{d.domain}</h4><p>Ownership: {d.status==='verified'?'Verified':'Awaiting DNS proof'}</p>
      <p>TXT name: <code>{d.challenge.name}</code></p><p>TXT value: <code>{d.challenge.value}</code></p>
      {['admin','operator'].includes(role)&&<Button type="button" disabled={busy} onClick={()=>void domainAction(d.domain,true)}>{d.status==='verified'?'Recheck DNS ownership':'Verify DNS ownership'}</Button>}
      <h5>Provider dispatch history</h5><p>Durable dispatch records, not current DNS, TLS or CDN health. Completed means a write receipt was recorded.</p>
      {d.dispatch?.length?<table><caption>{d.domain} — recorded provider actions</caption><thead><tr><th scope="col">Action</th><th scope="col">Outcome</th><th scope="col">Count</th></tr></thead><tbody>{d.dispatch.map(row=><tr key={row.action+':'+row.state}><td>{row.action}</td><td>{row.state}</td><td>{row.count}</td></tr>)}</tbody></table>:<p>No provider dispatch recorded.</p>}
      {d.dispatch?.some(row=>row.state==='unknown'||row.state==='claimed')&&<p role="status">Unsettled provider actions require operator review; do not assume routing is active.</p>}
    </section>)}
  </section>;
}
