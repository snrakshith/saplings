import {useState} from 'react';
import {useApi} from '../../app/api.ts';
import {useSession} from '../../app/session.tsx';
import {permits} from '../../../shared/identity.ts';
import {Button,Field,Notice,Panel,Result} from '../../components/primitives.tsx';
interface Asset {id:string;name:string;mime:string;public:boolean;size:number}
interface Site {slug:string;revision:number;activeId:string|null}
interface Deploy {id:string;revision:number;pages:{slug:string;title:string}[]}
export function PublishingWorkspace(){
 const {principal,token}=useSession();const {run,busy,error}=useApi();const writable=principal&&permits(principal.role,'write');
 const [assets,setAssets]=useState<Asset[]>([]),[fileId,setFileId]=useState(''),[isPublic,setPublic]=useState(false);
 const [sites,setSites]=useState<Site[]>([]),[slug,setSlug]=useState(''),[revision,setRevision]=useState('0'),[pages,setPages]=useState('[{"slug":"home","recordId":"","revision":2}]'),[deployments,setDeployments]=useState<Deploy[]>([]),[message,setMessage]=useState(''),[result,setResult]=useState<unknown>(null);
 async function listAssets(){const r=await run<{items:Asset[]}>('/siza/publishing/assets');if(r)setAssets(r.items);}
 async function listSites(){const r=await run<{items:Site[]}>('/siza/publishing/sites');if(r)setSites(r.items);}
 return <><Panel title="Shared image assets"><p>Register a PNG/JPEG file from your Vaulta workspace (up to 128 KiB). Public registration creates an immutable public image snapshot; only enable it for content intended for everyone.</p>
 {writable&&<form onSubmit={async e=>{e.preventDefault();if(await run('/siza/publishing/assets',{fileId,public:isPublic})){setFileId('');setPublic(false);await listAssets();}}}><Field label="Vaulta file ID"><input required value={fileId} onChange={e=>setFileId(e.target.value)}/></Field><Field label="Make asset public"><input type="checkbox" checked={isPublic} onChange={e=>setPublic(e.target.checked)}/></Field><Button disabled={busy}>Register image asset</Button></form>}
 <Button disabled={!token||busy} onClick={listAssets}>List image assets</Button>{assets.map(a=><article className="module-card" key={a.id}><strong>{a.name}</strong><span>{a.id} · {a.public?'public':'tenant only'} · {a.size} bytes</span>{writable&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/publishing/assets/'+a.id+'/remove',{}))await listAssets();}}>Remove asset</Button>}</article>)}
 </Panel><Panel title="Web Builder local hosting"><p>Deploy immutable snapshots of published public Web Builder pages. Each site has revision-based rollback and an explicit unpublish action. No cloud deployment is performed.</p>
 {writable&&<form onSubmit={async e=>{e.preventDefault();setMessage('');try{const r=await run('/siza/publishing/sites/'+encodeURIComponent(slug)+'/deploy',{revision:Number(revision),pages:JSON.parse(pages)});if(r){setResult(r);await listSites();}}catch{setMessage('Invalid pages JSON.');}}}><Field label="Site slug"><input required value={slug} onChange={e=>setSlug(e.target.value)}/></Field><Field label="Expected site revision"><input type="number" min={0} value={revision} onChange={e=>setRevision(e.target.value)}/></Field><Field label="Page deployment manifest (JSON)"><textarea value={pages} onChange={e=>setPages(e.target.value)}/></Field><Button disabled={busy}>Deploy site locally</Button></form>}
 <Button disabled={!token||busy} onClick={listSites}>List sites</Button>
 {sites.map(site=><article className="module-card" key={site.slug}><strong>{site.slug}</strong><span>revision {site.revision} · {site.activeId?'Published':'Unpublished'}</span><Button disabled={busy} onClick={async()=>{setSlug(site.slug);setRevision(String(site.revision));const r=await run<{items:Deploy[]}>('/siza/publishing/sites/'+site.slug+'/history');if(r)setDeployments(r.items);}}>Deployment history</Button>{writable&&site.activeId&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/publishing/sites/'+site.slug+'/activate',{revision:site.revision,id:null}))await listSites();}}>Unpublish</Button>}</article>)}
 {deployments.map(d=><article className="module-card" key={d.id}><strong>Deployment {d.revision}</strong>{d.pages.map(p=><div key={p.slug}>{sites.find(s=>s.slug===slug)?.activeId===d.id&&principal?<a target="_blank" rel="noreferrer" href={'/api/public/siza/site/'+encodeURIComponent(principal.tenantId)+'/'+encodeURIComponent(slug)+'/'+encodeURIComponent(p.slug)}>{p.title}</a>:p.title}</div>)}{writable&&<Button disabled={busy} onClick={async()=>{if(await run('/siza/publishing/sites/'+encodeURIComponent(slug)+'/activate',{revision:sites.find(s=>s.slug===slug)?.revision,id:d.id}))await listSites();}}>Activate deployment</Button>}</article>)}
 {(error||message)&&<Notice error>{error||message}</Notice>}<Result value={result}/>
 </Panel></>;
}
