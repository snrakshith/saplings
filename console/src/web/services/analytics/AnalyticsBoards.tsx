import { useState } from 'react';
import { Button, Card } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import type { Request } from '../RemoteConfig.js';
import type { Inventory } from '../miner-model.js';
import { MinerResults, type Result } from './MinerResults.js';
import { downloadAnalytics, downloadInsightCsv } from '../download-analytics.js';

type Board = { id: string; name: string; revision: number; visibility: 'private' | 'workspace'; reports: string[]; columns: 1 | 2; editable: boolean };
type Snapshot = { id: string; name: string; columns: number; range: { from: number; to: number }; cards: (Result & { id: string })[] };
const date = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
export function AnalyticsBoards({ request, inventory }: { request: Request; inventory: Inventory }) {
  const [boards, setBoards] = useState<Board[]>([]);
  const [draft, setDraft] = useState<Board>({ id: '', name: '', revision: 0, visibility: 'private', reports: [], columns: 2, editable: true });
  const [from, setFrom] = useState(() => date(-7));
  const [through, setThrough] = useState(() => date(-1));
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => setDraft({ id: '', name: '', revision: 0, visibility: 'private', reports: [], columns: 2, editable: true });
  async function run(task: () => Promise<void>) {
    setError(''); setNotice(''); setBusy(true);
    try { await task(); } catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  async function load() { setBoards((await request<{ boards: Board[] }>('/miner', { action: 'workspace-list' })).boards); }
  function move(index: number, direction: number) {
    setDraft((current) => { const reports = [...current.reports]; [reports[index], reports[index + direction]] = [reports[index + direction], reports[index]]; return { ...current, reports }; });
  }
  return <section className="panel" aria-label="Insight boards">
    <h2>Insight boards</h2><p>Compose saved reports into a private or workspace-visible board. Shared boards are read-only to other authorized workspace readers.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <Button disabled={busy} onClick={() => void run(load)}>Load insight boards</Button>
    <form className="feature-form" onSubmit={(event) => { event.preventDefault(); void run(async () => { const next = await request<{ boards: Board[] }>('/miner', { action: 'workspace-save-board', board: draft, revision: draft.revision }); setBoards(next.boards); setDraft(next.boards.find((item) => item.id === draft.id) ?? draft); setNotice('Insight board saved.'); }); }}>
      <fieldset disabled={busy}>
        <h3>{draft.revision ? 'Edit insight board' : 'Create insight board'}</h3>
        <div className="fields">
          <label className="field">Insight board ID<input required value={draft.id} readOnly={draft.revision > 0} onChange={(event) => setDraft({ ...draft, id: event.target.value })} /></label>
          <label className="field">Insight board name<input required value={draft.name} maxLength={100} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className="field">Board visibility<select value={draft.visibility} onChange={(event) => setDraft({ ...draft, visibility: event.target.value as Board['visibility'] })}><option value="private">Private</option><option value="workspace">Workspace readers</option></select></label>
          <label className="field">Board columns<select value={draft.columns} onChange={(event) => setDraft({ ...draft, columns: Number(event.target.value) as 1 | 2 })}><option value={1}>One</option><option value={2}>Two</option></select></label>
        </div>
        <h4>Choose up to six saved insights</h4>
        {inventory.reports.map((report) => { const id = String(report.id); return <label className="field" key={id}><span><input type="checkbox" checked={draft.reports.includes(id)} disabled={!draft.reports.includes(id) && draft.reports.length >= 6} onChange={(event) => setDraft({ ...draft, reports: event.target.checked ? [...draft.reports, id] : draft.reports.filter((item) => item !== id) })} /> {id}</span></label>; })}
        <ol>{draft.reports.map((id, index) => <li key={id}>{id} <Button type="button" variant="text" disabled={!index} onClick={() => move(index, -1)}>Move up</Button><Button type="button" variant="text" disabled={index === draft.reports.length - 1} onClick={() => move(index, 1)}>Move down</Button></li>)}</ol>
        <div className="actions"><Button type="submit" disabled={!draft.reports.length}>Save insight board</Button><Button type="button" variant="outlined" onClick={reset}>New board</Button></div>
      </fieldset>
    </form>
    <div className="fields"><label className="field">Board start day<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className="field">Board through day<input type="date" value={through} onChange={(event) => setThrough(event.target.value)} /></label></div>
    <ul className="rows feature-inventory">{boards.map((board) => <li key={board.id}><div><strong>{board.name}</strong><p>{board.visibility} · {board.reports.length} insights</p></div><div className="actions"><Button disabled={busy} onClick={() => void run(async () => { setSnapshot(undefined); setSnapshot(await request<Snapshot>('/miner', { action: 'workspace-run-board', id: board.id, from: Date.parse(from), to: Date.parse(through) + 86400000 })); })}>Run board {board.id}</Button>{board.editable && <><Button disabled={busy} variant="outlined" onClick={() => setDraft(board)}>Edit board {board.id}</Button><Button disabled={busy} variant="text" onClick={() => { if (window.confirm('Delete this board? Saved reports are retained.')) void run(async () => { setBoards((await request<{ boards: Board[] }>('/miner', { action: 'workspace-delete-board', id: board.id, revision: board.revision })).boards); reset(); setSnapshot(undefined); }); }}>Delete board {board.id}</Button></>}</div></li>)}</ul>
    {snapshot && <section><h3>{snapshot.name}</h3><p>Aggregate board snapshot · {new Date(snapshot.range.from).toISOString().slice(0, 10)} to {new Date(snapshot.range.to).toISOString().slice(0, 10)} (exclusive)</p><div className="actions"><Button onClick={() => downloadAnalytics('miner-board.json', snapshot)}>Export board JSON</Button><Button variant="outlined" onClick={() => downloadInsightCsv('miner-board.csv', snapshot)}>Export board CSV</Button></div><div className="miner-board-grid" data-columns={snapshot.columns}>{snapshot.cards.map((card) => <Card variant="outlined" className="miner-board-card" key={card.id}><h3>{card.id}</h3><MinerResults result={card} /></Card>)}</div></section>}
  </section>;
}
