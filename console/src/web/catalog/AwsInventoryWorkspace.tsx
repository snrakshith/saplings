import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../api.js';
type Scope={account:string;region:string};
type Row=Scope & {id:string;service:string;dependencies:string[]};
type Page={items:Row[];next:string|null;checkedAt:string};
export function AwsInventoryWorkspace({api}:{api:ReturnType<typeof consoleApi>}) {
  const [scopes,setScopes]=useState<Scope[]>([]);
  const [configured,setConfigured]=useState<boolean>();
  const [selected,setSelected]=useState('');
  const [service,setService]=useState('vpc');
  const [page,setPage]=useState<Page>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function run(task:()=>Promise<void>){setBusy(true);setError('');try{await task()}catch(e){setError(message(e))}finally{setBusy(false)}}
  async function load(after?:string){
    const scope=scopes.find(s=>JSON.stringify(s)===selected);
    if(!scope)return;
    const params=new URLSearchParams({...scope,service,...(after&&{after})});
    setPage(undefined);setPage(await api<Page>('/aws-inventory?'+params));
  }
  return <section className="panel"><h2>AWS inventory</h2><p>Read-only host-approved account and region bindings. No credentials are entered here.</p>
    <Button disabled={busy} onClick={()=>void run(async()=>{const result=await api<{configured:boolean;scopes:Scope[]}>('/aws-inventory');setConfigured(result.configured);setScopes(result.scopes);setSelected(result.scopes[0]?JSON.stringify(result.scopes[0]):'');setPage(undefined)})}>Load configured accounts</Button>
    {configured===false&&<p role="status">AWS discovery is not configured.</p>}
    {configured&&<><label className="field">Account and region<select disabled={busy} value={selected} onChange={e=>{setSelected(e.target.value);setPage(undefined)}}>{scopes.map(s=><option key={JSON.stringify(s)} value={JSON.stringify(s)}>{s.account} · {s.region}</option>)}</select></label>
      <label className="field">Resource type<select disabled={busy} value={service} onChange={e=>{setService(e.target.value);setPage(undefined)}}>{['vpc','subnet','ec2','eks','rds'].map(s=><option key={s}>{s}</option>)}</select></label>
      <Button disabled={busy||!selected} onClick={()=>void run(()=>load())}>Discover resources</Button></>}
    {error&&<p role="alert">{error}</p>}
    {page&&<><p>Observed {page.checkedAt} · current page only</p>{!page.items.length?<p>No resources returned.</p>:<table><caption>Scoped AWS resources</caption><thead><tr><th>Resource</th><th>Dependencies</th></tr></thead><tbody>{page.items.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.dependencies.join(', ')||'None reported'}</td></tr>)}</tbody></table>}{page.next&&<Button disabled={busy} onClick={()=>void run(()=>load(page.next!))}>Next page</Button>}</>}
  </section>
}
