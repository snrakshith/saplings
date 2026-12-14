import { useState } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { permits } from '../../../shared/identity.ts';
import type { VaultaItem } from '../../../shared/vaulta.ts';
import { Button, Field, Notice, Panel } from '../../components/primitives.tsx';

export function VaultaWorkspace() {
  const { principal, token } = useSession();
  const { run, busy, error } = useApi();
  const writable = principal && permits(principal.role, 'write');
  const [items, setItems] = useState<VaultaItem[]>([]);
  const [folder, setFolder] = useState<string | null>(null);
  const [mode, setMode] = useState('folder');
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [target, setTarget] = useState('');
  const [recipient, setRecipient] = useState('');
  const [expires,setExpires]=useState('');const [permission,setPermission]=useState<'read'|'write'>('read');
  const [usage,setUsage]=useState<{bytes:number;quotaBytes:number;items:number;maxItems:number}|null>(null);
  const [shareLink,setShareLink]=useState('');
  const [shares,setShares]=useState<{fileId:string;id:string;expiresAt:string}[]>([]);
  const [uploading,setUploading]=useState(false);
  const [resumeId,setResumeId]=useState('');
  const [confirm,setConfirm]=useState('');
  const [message, setMessage] = useState('');
  async function refresh(nextMode = mode, parent = folder) {
    const params = new URLSearchParams({ mode: nextMode, q: query });
    if (parent) params.set('parentId', parent);
    const response = await run<{ items: VaultaItem[] }>('/siza/vaulta?' + params);
    if (response) setItems(response.items);
  }
  async function create() {
    setMessage('');
    if (!name && !file) { setMessage('Enter a folder name or choose a file.'); return; }
    if(file&&file.size>8*1024*1024){setMessage('File limit is 8 MiB.');return;}
    setUploading(true);
    try{
      let saved:unknown;
      if(file&&file.size>131072){
        const expectedSha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
        const upload=resumeId?await run<{id:string;offset:number;size:number;name:string;expectedSha256?:string}>('/siza/vaulta/uploads/'+encodeURIComponent(resumeId)):await run<{id:string;offset:number;size?:number;name?:string;expectedSha256?:string}>('/siza/vaulta/uploads',{name:name||file.name,parentId:folder,size:file.size,expectedSha256});
        if(!upload)return;
        if(resumeId&&(upload.size!==file.size||upload.name!==(name||file.name)||upload.expectedSha256!==expectedSha256)){setMessage('Select the same original file and filename to resume.');return;}setResumeId(upload.id);
        for(let offset=upload.offset;offset<file.size;offset+=131072){
          const bytes=new Uint8Array(await file.slice(offset,offset+131072).arrayBuffer());
          const part=await run('/siza/vaulta/uploads/'+upload.id+'/chunk',{offset,base64:btoa(Array.from(bytes,n=>String.fromCharCode(n)).join(''))});
          if(!part){setMessage('Upload interrupted; incomplete data expires automatically.');return;}
        }
        saved=await run('/siza/vaulta/uploads/'+upload.id+'/finish',{});
      }else{
        const base64=file?btoa(Array.from(new Uint8Array(await file.arrayBuffer()),n=>String.fromCharCode(n)).join('')):undefined;
        saved=await run('/siza/vaulta',{name:name||file?.name,parentId:folder,base64});
      }
      if(saved){setResumeId('');setName('');setFile(null);await refresh('folder');}
    }finally{setUploading(false);}

  }
  async function mutate(item: VaultaItem, action: string, value?: string | null) {
    if (await run('/siza/vaulta/' + item.id + '/mutate', { revision: item.revision, action, value })) await refresh();
  }
  async function download(item: VaultaItem) {
    const data = await run<{ name: string; base64: string; size:number; sha256:string }>('/siza/vaulta/' + item.id + '/download');
    if (!data) return;
    const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0));
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
    if(bytes.length!==data.size||digest!==data.sha256){setMessage('Download failed integrity verification.');return;}
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = data.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Panel title="Vaulta">
    {principal&&permits(principal.role,'members')&&<Button disabled={busy||uploading} onClick={async()=>{const result=await run<{migrated:number;remaining:number;provider:string}>('/siza/vaulta/objects/migrate-inline',{limit:5});if(result)setMessage('Migrated '+result.migrated+' legacy files; '+result.remaining+' remaining using '+result.provider+'.');}}>Migrate legacy file objects</Button>}
    <p>Tenant-scoped file and folder storage, with per-owner access and explicit read sharing. Files up to 8 MiB, 64 MiB per tenant, recursive folder operations and revocable public download links.</p>
    <div className="actions">{['folder','trash','starred','shared','search'].map(x => <Button key={x} disabled={!token || busy || uploading} aria-pressed={mode === x} onClick={() => { setMode(x); if (x !== 'search') void refresh(x); }}>{x}</Button>)}<Button disabled={!token || busy || uploading} onClick={() => { setFolder(null); setMode('folder'); void refresh('folder', null); }}>Root</Button></div>
    {mode === 'search' && <Field label="Search filename"><input value={query} onChange={e => setQuery(e.target.value)} /></Field>}
    <Button disabled={!token || busy || uploading} onClick={() => void refresh()}>Refresh files</Button><Button disabled={!token||busy||uploading} onClick={async()=>{const value=await run<NonNullable<typeof usage>>('/siza/vaulta/usage');if(value)setUsage(value);}}>Storage usage</Button>{usage&&<p>{usage.bytes} / {usage.quotaBytes} bytes; {usage.items} / {usage.maxItems} items</p>}
    {writable && <form onSubmit={e => { e.preventDefault(); void create(); }}>
      <Field label="File or folder name"><input value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Binary file (optional)"><input key={file?.name ?? 'empty'} type="file" onChange={e => setFile(e.target.files?.[0] ?? null)} /></Field>
      <Field label="Resume upload ID (optional)"><input value={resumeId} onChange={e=>setResumeId(e.target.value)}/></Field>
      <Button disabled={busy||uploading}>{uploading?'Uploading…':'Create folder or upload file'}</Button>
    </form>}
    <Field label="Rename / copy name or destination folder ID"><input value={target} onChange={e => setTarget(e.target.value)} /></Field>
    <Field label="Share recipient member ID"><input value={recipient} onChange={e => setRecipient(e.target.value)} /></Field>
    <Field label="Member share permission"><select value={permission} onChange={e=>setPermission(e.target.value as 'read'|'write')}><option value="read">Read</option><option value="write">Read and rename shared item</option></select></Field><Field label="Share expiry (optional)"><input type="datetime-local" value={expires} onChange={e=>setExpires(e.target.value)}/></Field>
    {mode==='trash'&&writable&&<div><Button disabled={busy||confirm!=='EMPTY_TRASH'} onClick={async()=>{const result=await run<{deleted:number;remaining:number}>('/siza/vaulta/trash/empty',{confirm,expiredOnly:false});if(result){setMessage('Deleted '+result.deleted+' items; '+result.remaining+' trash roots remain.');await refresh();}}}>Empty trash (type EMPTY_TRASH below)</Button><Button disabled={busy||confirm!=='EMPTY_TRASH'} onClick={async()=>{const result=await run<{deleted:number;remaining:number}>('/siza/vaulta/trash/empty',{confirm,expiredOnly:true});if(result){setMessage('Deleted '+result.deleted+' expired items.');await refresh();}}}>Clean up trash older than 30 days</Button></div>}
    {mode==='trash'&&<Field label="Confirm permanent deletion by item ID"><input value={confirm} onChange={e=>setConfirm(e.target.value)}/></Field>}
    {shareLink&&<Field label="Public share link (copy now)"><input readOnly value={shareLink}/></Field>}
    {shares.map(s=><article key={s.id}><span>Share {s.id} · expires {new Date(s.expiresAt).toLocaleString()}</span><Button disabled={busy||uploading} onClick={async()=>{if(await run('/siza/vaulta/'+s.fileId+'/public-shares/'+s.id+'/revoke',{})){setShares(old=>old.filter(x=>x.id!==s.id));setShareLink('');}}}>Revoke public link</Button></article>)}
    {items.map(item => <article className="module-card" key={item.id}><strong>{item.name}</strong><span>{item.kind} · {item.size} bytes · {item.id}</span>
      <div className="actions">{!item.trashed && item.kind === 'folder' && <Button onClick={() => { setFolder(item.id); setMode('folder'); void refresh('folder', item.id); }}>Open folder</Button>}
        {!item.trashed && item.kind === 'file' && <Button disabled={busy||uploading} onClick={() => void download(item)}>Download</Button>}
        {!item.trashed && <Button disabled={busy||uploading} onClick={async () => { if (await run('/siza/vaulta/' + item.id + '/star', { enabled: !item.starred })) await refresh(); }}>{item.starred ? 'Unstar' : 'Star'}</Button>}
        {writable&&!item.trashed&&principal.userId!==item.ownerId&&!['owner','admin'].includes(principal.role)&&<Button disabled={busy||!target} onClick={()=>void mutate(item,'rename',target)}>Rename (requires write grant)</Button>}
        {writable && (principal.userId === item.ownerId || ['owner','admin'].includes(principal.role)) && (item.trashed ? <><Button disabled={busy||uploading} onClick={() => void mutate(item,'restore')}>Restore</Button><Button disabled={busy||confirm!==item.id} onClick={async()=>{if(await run('/siza/vaulta/'+item.id+'/purge',{revision:item.revision,confirm})){setConfirm('');await refresh();}}}>Permanently delete</Button></> : <>
          <Button disabled={busy || !target} onClick={() => void mutate(item,'rename',target)}>Rename</Button>
          <Button disabled={busy||uploading} onClick={() => void mutate(item,'move',target || null)}>Move</Button>
          {item.kind === 'folder' && <><Button disabled={busy||uploading||!target} onClick={()=>void mutate(item,'copy',target)}>Copy folder recursively</Button>{[true,false].map(enabled=><Button key={String(enabled)} disabled={busy||!recipient} onClick={async()=>{await run('/siza/vaulta/'+item.id+'/share',{userId:recipient,enabled,permission,expiresAt:enabled&&expires?new Date(expires).toISOString():null});}}>{enabled?'Share folder':'Revoke folder share'}</Button>)}</>}
          {item.kind === 'file' && <><Button disabled={busy||uploading} onClick={async()=>{const value=await run<{token:string}>('/siza/vaulta/'+item.id+'/public-shares',{hours:24});if(value)setShareLink(location.origin+'/share/vaulta#'+value.token);}}>Create 24-hour public link</Button><Button disabled={busy||uploading} onClick={async()=>{const value=await run<{items:typeof shares}>('/siza/vaulta/'+item.id+'/public-shares');if(value)setShares(value.items);}}>List public links</Button><Button disabled={busy || !target} onClick={() => void mutate(item,'copy',target)}>Copy</Button>{[true,false].map(enabled => <Button key={String(enabled)} disabled={busy || !recipient} onClick={async () => { await run('/siza/vaulta/' + item.id + '/share', { userId: recipient, enabled,permission,expiresAt:enabled&&expires?new Date(expires).toISOString():null }); }}>{enabled ? 'Share member access' : 'Revoke share'}</Button>)}</>}
          <Button disabled={busy||uploading} onClick={() => void mutate(item,'trash')}>Trash</Button>
        </>)}
      </div></article>)}
    {(message || error) && <Notice error>{message || error}</Notice>}
  </Panel>;
}
