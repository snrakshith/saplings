import React, {useEffect,useState} from 'react';
import {ShellSlotsContext} from './slots';
import './shell.css';

const groups = [
  { name: 'Platform administration', links: [['Configuration','/config'],['DCS feature flags','/dcs']] },
  { name: 'Content management', links: [['CMS Editor','/cms'],['CMS','/content-studio']] },
  { name: 'Learning management', links: [['LMS','/lms']] },
  { name: 'Marketing & sales', links: [['Ads','/business-suite/ReachOS/Marketing/campaigns'],['CRM','/business-suite/DealOS/CRM/contacts'],['Pre-sales','/business-suite/DealOS/PreSales/quotes']] },
  { name: 'Customer experience', links: [['Support','/business-suite/CareOS/CareOS/tickets']] },
  { name: 'People & workforce', links: [['HRMS','/business-suite/PeopleOS/PeopleOS/employees'],['WFM','/business-suite/PeopleOS/WorkforceOS/capacity_plans']] },
  { name: 'Forms and surveys', links: [['Forms','/forma']] },
  { name: 'Productivity', links: [['Task Master','/task-master']] },
  { name: 'Document management', links: [['Vaulta','/vaulta']] },
  { name: 'Business operations', links: [['Business Suite','/business-suite']] },
  { name: 'Website creation', links: [['Web Builder','/web-builder']] },
] as const;

// Domain navigation deliberately loads a new document to isolate existing global
// styles, router basenames and provider state without rewriting domain components.
export const Sidebar: React.FC<{navigationRef:(node:HTMLDivElement|null)=>void;open:boolean}> = ({navigationRef,open}) => {
  const [pathname,setPathname]=useState(window.location.pathname);
  useEffect(()=>{const sync=()=>setPathname(window.location.pathname);window.addEventListener('popstate',sync);window.addEventListener('siza:navigation',sync);return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('siza:navigation',sync);};},[]);
  const [token,setToken]=useState(sessionStorage.getItem('sapling_token')||'');
  const [draft,setDraft]=useState('');
  const [actor,setActor]=useState<{role:string;grants:Record<string,string>;enabledDomains?:string[];planKey?:string}|null>(null);
  const [authStatus,setAuthStatus]=useState('Sign in with a workspace token');
  const [subscription,setSubscription]=useState<{planKey:string;enabledDomains:string[];sync:{state:string;revision:number;updated_at:string}|null}|null>(null),[subscriptionError,setSubscriptionError]=useState('');
  async function loadSubscription(){setSubscriptionError('');try{const r=await fetch('/business-suite/api/workspace/subscription',{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('Subscription unavailable');setSubscription(await r.json());}catch{setSubscriptionError('Subscription unavailable');}}
  useEffect(()=>{
    const abort=new AbortController();
    setActor(null);
    if(!token){setAuthStatus('Sign in with a workspace token');return;}
    setAuthStatus('Verifying membership…');
    fetch('/business-suite/api/me',{headers:{Authorization:'Bearer '+token},signal:abort.signal})
      .then(async r=>{if(!r.ok)throw Error('Membership denied');return r.json();})
      .then(a=>{if(!abort.signal.aborted){setActor(a);setAuthStatus('Workspace membership verified');}})
      .catch(()=>{if(!abort.signal.aborted)setAuthStatus('Workspace identity unavailable or denied');});
    return ()=>abort.abort();
  },[token]);
  const [inbox,setInbox]=useState<{id:string;resource:string;event_type:string;created_at:string;read_at?:string|null}[]>([]);
  const [inboxError,setInboxError]=useState('');
  const [inboxOpen,setInboxOpen]=useState(false);
  const [inboxRefresh,setInboxRefresh]=useState(0),[marking,setMarking]=useState<string|null>(null);
  async function markRead(id:string){setMarking(id);setInboxError('');try{const r=await fetch('/business-suite/api/workspace/notifications/'+encodeURIComponent(id)+'/read',{method:'PUT',headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('Unable to mark notification read');const result=await r.json();if(sessionStorage.getItem('sapling_token')===token)setInbox(old=>old.map(n=>n.id===id?{...n,read_at:result.read_at}:n));}catch{setInboxError('Unable to mark notification read');}finally{setMarking(null);}}
  useEffect(()=>{
    const abort=new AbortController();setInbox([]);setInboxError('');
    if(!actor||!token||!inboxOpen)return;
    fetch('/business-suite/api/workspace/notifications',{headers:{Authorization:'Bearer '+token},signal:abort.signal})
      .then(async r=>{if(!r.ok)throw Error('Inbox unavailable');return r.json();})
      .then(rows=>{if(!abort.signal.aborted)setInbox(rows);})
      .catch(()=>{if(!abort.signal.aborted)setInboxError('Inbox unavailable');});
    return ()=>abort.abort();
  },[actor,token,inboxOpen,inboxRefresh]);
  const protectedLinks:Record<string,string>={Ads:'ads',CRM:'crm','Pre-sales':'crm',Support:'support',HRMS:'hrms',WFM:'wfm',Forms:'forms',LMS:'lms',CMS:'cms','CMS Editor':'cms'};
  const visible=(label:string)=>{const domain=protectedLinks[label];if(!domain)return true;if(!actor)return false;const allowed=(d:string)=>(!actor.enabledDomains||actor.enabledDomains.includes(d))&&(actor.role==='admin'||['read','write'].includes(actor.grants[d]||''));return allowed(domain)||(label==='Pre-sales'&&allowed('presales'));};
  return <nav id="siza-navigation" aria-label="Siza domains" data-open={open}>
    <div style={{fontWeight:700,fontSize:20,marginBottom:24}}>Siza</div>
    <form onSubmit={e=>{e.preventDefault();sessionStorage.setItem('sapling_token',draft.trim());setToken(draft.trim());window.location.reload();}} style={{marginBottom:16}}>
      <label htmlFor="siza-token">Workspace token</label>
      <input id="siza-token" type="password" autoComplete="off" value={draft} onChange={e=>setDraft(e.target.value)} style={{width:'100%',boxSizing:'border-box'}}/>
      <button type="submit" disabled={!draft.trim()}>Connect</button>
      {token&&<button type="button" onClick={()=>{sessionStorage.removeItem('sapling_token');setToken('');window.location.reload();}}>Disconnect</button>}
      <p role="status" style={{fontSize:11}}>{authStatus}</p>
    </form>
    {actor&&(!actor.enabledDomains||actor.enabledDomains.includes('support'))&&['read','write'].includes(actor.grants['support-portal']||'')&&<a href="/business-suite/support-portal" style={{display:'block',padding:'8px 10px'}}>Customer support portal</a>}
    {actor?.role==='admin'&&<a href="/workspace/integrations" style={{display:'block',padding:'8px 10px'}}>Business integrations</a>}
    {actor?.role==='admin'&&<a href="/workspace/recovery" style={{display:'block',padding:'8px 10px'}}>Event recovery</a>}
    {actor?.role==='admin'&&<details><summary>Workspace subscription</summary><button type="button" onClick={()=>void loadSubscription()}>Load entitlement status</button>{subscriptionError&&<p role="alert">{subscriptionError}</p>}{subscription&&<div><p>Plan: {subscription.planKey}</p><p>{subscription.sync?'State: '+subscription.sync.state+' · revision '+subscription.sync.revision:'Local configuration; no verified billing sync yet'}</p><p>Enabled domains: {subscription.enabledDomains.join(', ')||'None'}</p></div>}</details>}
    {actor?.role==='admin'&&<a href="/workspace/members" style={{display:'block',padding:'8px 10px'}}>Workspace members</a>}
    {actor&&<div style={{marginBottom:16}}>
      <button type="button" aria-expanded={inboxOpen} onClick={()=>setInboxOpen(v=>!v)}>Workspace inbox{inboxOpen?` (${inbox.filter(n=>!n.read_at).length} unread)`:''}</button>
      {inboxOpen&&<section aria-label="Workspace notifications">
        <button type="button" onClick={()=>setInboxRefresh(v=>v+1)}>Refresh</button>{inboxError&&<p role="alert">{inboxError}</p>}{!inbox.length?<p>No recent notifications.</p>:<ul style={{paddingLeft:16}}>{inbox.map(n=><li key={n.id} style={{fontWeight:n.read_at?400:600}}>{n.resource.replaceAll('_',' ')} · {n.event_type.replace('business.','')}<br/><small>{new Date(n.created_at).toLocaleString()}</small>{!n.read_at&&<button type="button" disabled={marking!==null} onClick={()=>void markRead(n.id)}>Mark read</button>}</li>)}</ul>}
      </section>}
    </div>}
    <details className="siza-domain-switcher" open><summary>Switch workspace</summary>
    {groups.filter(group=>group.links.some(([label])=>visible(label))).map(group => <div key={group.name} style={{marginBottom:20}}>
      <div style={{fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'.04em',color:'#666',marginBottom:6}}>{group.name}</div>
      {group.links.filter(([label])=>visible(label)).map(([label, href]) => {
        const businessPrefix=href.startsWith('/business-suite/')?href.split('/').slice(0,-1).join('/')+'/':null;
        const active = pathname === href || (href!=='/business-suite' && pathname.startsWith(href + '/')) || (!!businessPrefix&&pathname.startsWith(businessPrefix)) || (href==='/business-suite'&&pathname.startsWith('/business-suite/governance/')) || (href==='/forma'&&pathname.startsWith('/form/')) || (pathname === '/' && href === '/config');
        return <a key={href} href={href} aria-current={active ? 'page' : undefined} style={{display:'block',padding:'8px 10px',margin:'2px 0',borderRadius:4,textDecoration:'none',color:active?'#1976d2':'#333',background:active?'#e3f2fd':'transparent',fontWeight:active?600:400}}>{label}</a>;
      })}
    </div>)}</details>
    <div id="siza-feature-navigation" ref={navigationRef}/>
  </nav>;
};
const workspaceTitles:Record<string,string>={config:'Configuration Manager',dcs:'DCS Flag Manager',cms:'CMS Editor','content-studio':'Content Studio',forma:'Forms',form:'Forms',lms:'Learning Management System','task-master':'Task Master',vaulta:'Document Master','web-builder':'Web Builder','business-suite':'Business Suite',workspace:'Workspace'};
export const AppWrapper: React.FC<{children: React.ReactNode}> = ({children}) => {
 const [navigation,setNavigation]=useState<HTMLDivElement|null>(null),[actions,setActions]=useState<HTMLDivElement|null>(null),[open,setOpen]=useState(false);
 const title=workspaceTitles[window.location.pathname.split('/')[1]]??'Configuration Manager';
 return <ShellSlotsContext.Provider value={{navigation,actions,onNavigate:()=>setOpen(false)}}>
  <div id="siza-shell" onKeyDown={e=>{if(e.key==='Escape'&&open){setOpen(false);document.querySelector<HTMLButtonElement>('#siza-header .siza-menu-toggle')?.focus();}}}>
   <Sidebar navigationRef={setNavigation} open={open}/>
   <div id="siza-workspace">
    <header id="siza-header"><div className="siza-header-title"><button className="siza-menu-toggle" type="button" aria-controls="siza-navigation" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Menu</button><span className="siza-header-brand">Siza /</span><strong>{title}</strong></div><div id="siza-header-actions" ref={setActions}/></header>
    <div id="siza-workspace-content" role="region" aria-label="Workspace content">{children}</div>
   </div>
  </div>
 </ShellSlotsContext.Provider>;
};
