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
    let base64: string | undefined;
    if (file) {
      if (file.size > 131072) { setMessage('File limit is 128 KiB.'); return; }
      const bytes = new Uint8Array(await file.arrayBuffer());
      base64 = btoa(Array.from(bytes, n => String.fromCharCode(n)).join(''));
    }
    if (await run('/siza/vaulta', { name: name || file?.name, parentId: folder, base64 })) { setName(''); setFile(null); await refresh('folder'); }
  }
  async function mutate(item: VaultaItem, action: string, value?: string | null) {
    if (await run('/siza/vaulta/' + item.id + '/mutate', { revision: item.revision, action, value })) await refresh();
  }
  async function download(item: VaultaItem) {
    const data = await run<{ name: string; base64: string }>('/siza/vaulta/' + item.id + '/download');
    if (!data) return;
    const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = data.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Panel title="Vaulta">
    <p>Tenant-scoped file and folder storage, with per-owner access and explicit read sharing. Files up to 128 KiB.</p>
    <div className="actions">{['folder','trash','starred','shared','search'].map(x => <Button key={x} disabled={!token || busy} aria-pressed={mode === x} onClick={() => { setMode(x); if (x !== 'search') void refresh(x); }}>{x}</Button>)}<Button disabled={!token || busy} onClick={() => { setFolder(null); setMode('folder'); void refresh('folder', null); }}>Root</Button></div>
    {mode === 'search' && <Field label="Search filename"><input value={query} onChange={e => setQuery(e.target.value)} /></Field>}
    <Button disabled={!token || busy} onClick={() => void refresh()}>Refresh files</Button>
    {writable && <form onSubmit={e => { e.preventDefault(); void create(); }}>
      <Field label="File or folder name"><input value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Binary file (optional)"><input key={file?.name ?? 'empty'} type="file" onChange={e => setFile(e.target.files?.[0] ?? null)} /></Field>
      <Button disabled={busy}>Create folder or upload file</Button>
    </form>}
    <Field label="Rename / copy name or destination folder ID"><input value={target} onChange={e => setTarget(e.target.value)} /></Field>
    <Field label="Share recipient member ID"><input value={recipient} onChange={e => setRecipient(e.target.value)} /></Field>
    {items.map(item => <article className="module-card" key={item.id}><strong>{item.name}</strong><span>{item.kind} · {item.size} bytes · {item.id}</span>
      <div className="actions">{!item.trashed && item.kind === 'folder' && <Button onClick={() => { setFolder(item.id); setMode('folder'); void refresh('folder', item.id); }}>Open folder</Button>}
        {!item.trashed && item.kind === 'file' && <Button disabled={busy} onClick={() => void download(item)}>Download</Button>}
        {!item.trashed && <Button disabled={busy} onClick={async () => { if (await run('/siza/vaulta/' + item.id + '/star', { enabled: !item.starred })) await refresh(); }}>{item.starred ? 'Unstar' : 'Star'}</Button>}
        {writable && (principal.userId === item.ownerId || ['owner','admin'].includes(principal.role)) && (item.trashed ? <Button disabled={busy} onClick={() => void mutate(item,'restore')}>Restore</Button> : <>
          <Button disabled={busy || !target} onClick={() => void mutate(item,'rename',target)}>Rename</Button>
          <Button disabled={busy} onClick={() => void mutate(item,'move',target || null)}>Move</Button>
          {item.kind === 'file' && <><Button disabled={busy || !target} onClick={() => void mutate(item,'copy',target)}>Copy</Button>{[true,false].map(enabled => <Button key={String(enabled)} disabled={busy || !recipient} onClick={async () => { await run('/siza/vaulta/' + item.id + '/share', { userId: recipient, enabled }); }}>{enabled ? 'Share read access' : 'Revoke share'}</Button>)}</>}
          <Button disabled={busy} onClick={() => void mutate(item,'trash')}>Trash</Button>
        </>)}
      </div></article>)}
    {(message || error) && <Notice error>{message || error}</Notice>}
  </Panel>;
}
