import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../api.js';
import type { Request } from './RemoteConfig.js';

const day = 86400000;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const kinds = ['dau', 'wau', 'mau', 'activation', 'volume'] as const;
type Widget = (typeof kinds)[number];
type Dashboard = { id: string; name: string; owner: string; widgets: Widget[]; revision: number };
type Page = { items: Dashboard[]; next: string | null };
type Metrics = {
  dau: number; wau: number; mau: number;
  completeWindows: Record<'dau' | 'wau' | 'mau', boolean>;
  activation: { signups: number; activated: number; rate: number | null };
  daily: { date: string; volume: number; active: number }[];
};

export function ProductAnalytics({ request }: { request: Request }) {
  const [from, setFrom] = useState(() => date(Date.now() - 30 * day));
  const [through, setThrough] = useState(() => date(Date.now() - day));
  const [campaigns, setCampaigns] = useState<{
    attributionDays: number; unattributed: number;
    campaigns: {source:string; medium:string; touches:number; conversions:number}[];
    coupons: {code:string; redemptions:number; uniqueRedeemers:number; conversions:number; conversionRate:number|null}[];
  }>();
  const [attributionDays, setAttributionDays] = useState(7);
  const [metrics, setMetrics] = useState<Metrics>();
  const [page, setPage] = useState<Page>();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [widgets, setWidgets] = useState<Widget[]>([...kinds]);
  const [revision, setRevision] = useState<number>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const load = async (after?: string) => {
    setPage(await request<Page>('/miner', { action: 'product-dashboard-list', after }));
  };
  async function run(task: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await task(); } catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  }
  function reset() {
    setId(''); setName(''); setWidgets([...kinds]); setRevision(undefined);
  }
  return (
    <section className="panel" aria-label="Product analytics">
      <h2>Product analytics and saved dashboards</h2>
      <p>Versioned product events. Aggregates only; no raw subject identifiers.</p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          setMetrics(undefined);
          setMetrics(await request<Metrics>('/miner', { action: 'product-metrics', from: Date.parse(from), to: Math.min(Date.parse(through) + day, Date.now()) }));
        });
      }}>
        <fieldset disabled={busy}>
          <legend>Report window (UTC)</legend>
          <label className="field">Start day<input type="date" required value={from} onChange={(e) => { setFrom(e.target.value); setMetrics(undefined); setCampaigns(undefined); }} /></label>
          <label className="field">Through day<input type="date" required value={through} onChange={(e) => { setThrough(e.target.value); setMetrics(undefined); setCampaigns(undefined); }} /></label>
          <Button type="submit">Run product metrics</Button>
        </fieldset>
      </form>
      {metrics && (
        <>
          <dl>
            {(['dau', 'wau', 'mau'] as const).map((kind) => (
              <div key={kind}><dt>{kind.toUpperCase()}</dt><dd>{metrics[kind]}{!metrics.completeWindows[kind] && ' (partial window)'}</dd></div>
            ))}
            <dt>Activation</dt><dd>{metrics.activation.activated} / {metrics.activation.signups} ({metrics.activation.rate === null ? 'No signups' : (metrics.activation.rate * 100).toFixed(1) + '%'})</dd>
          </dl>
          <table><caption>UTC daily activity and volume</caption><thead><tr><th>Day</th><th>Events</th><th>Active users</th></tr></thead><tbody>
            {metrics.daily.map((row) => <tr key={row.date}><th scope="row">{row.date}</th><td>{row.volume}</td><td>{row.active}</td></tr>)}
          </tbody></table>
        </>
      )}
      <h3>Campaign and coupon telemetry</h3>
      <p>Last touch within the report window; not a financial ledger or proof of payment.</p>
      <label className="field">Attribution days<input type="number" min={1} max={30} value={attributionDays} onChange={e=>{setAttributionDays(Number(e.target.value));setCampaigns(undefined);}} /></label>
      <Button disabled={busy || !Number.isInteger(attributionDays) || attributionDays<1 || attributionDays>30} onClick={()=>void run(async()=>{
        setCampaigns(undefined);
        setCampaigns(await request('/miner',{action:'product-campaigns',from:Date.parse(from),to:Math.min(Date.parse(through)+day,Date.now()),attributionDays}));
      })}>Run campaign analytics</Button>
      {campaigns && <>
        <p>Unattributed conversions: {campaigns.unattributed}</p>
        <table><caption>Campaign attribution</caption><thead><tr><th>Source</th><th>Medium</th><th>Touches</th><th>Conversions</th></tr></thead><tbody>{campaigns.campaigns.map(row=><tr key={row.source+':'+row.medium}><td>{row.source}</td><td>{row.medium}</td><td>{row.touches}</td><td>{row.conversions}</td></tr>)}</tbody></table>
        <table><caption>Coupon telemetry</caption><thead><tr><th>Code</th><th>Redemptions</th><th>Unique redeemers</th><th>Conversions</th><th>Rate</th></tr></thead><tbody>{campaigns.coupons.map(row=><tr key={row.code}><td>{row.code}</td><td>{row.redemptions}</td><td>{row.uniqueRedeemers}</td><td>{row.conversions}</td><td>{row.conversionRate===null?'—':(row.conversionRate*100).toFixed(1)+'%'}</td></tr>)}</tbody></table>
      </>}
      <h3>Saved dashboard definitions</h3>
      <p>Definitions are private to the signed-in runtime operator. Saving requires Miner admin permission.</p>
      <Button disabled={busy} onClick={() => void run(() => load())}>Load dashboards</Button>
      {page && !page.items.length && <p>No saved dashboards.</p>}
      {page?.items.map((row) => (
        <div key={row.id}>
          <p>{row.name} · {row.widgets.join(', ')} · revision {row.revision}</p>
          <Button type="button" disabled={busy} onClick={() => { setId(row.id); setName(row.name); setWidgets(row.widgets); setRevision(row.revision); }}>Edit dashboard</Button>
          <Button type="button" disabled={busy} onClick={() => {
            if (!window.confirm('Delete this saved dashboard definition?')) return;
            void run(async () => { await request('/miner', { action: 'product-dashboard-delete', id: row.id, revision: row.revision }); reset(); await load(); setNotice('Dashboard deleted.'); });
          }}>Delete dashboard</Button>
        </div>
      ))}
      {page?.next && <Button disabled={busy} onClick={() => void run(() => load(page.next!))}>Next dashboards</Button>}
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          await request('/miner', { action: revision === undefined ? 'product-dashboard-create' : 'product-dashboard-update', dashboard: { id, name, widgets }, revision });
          reset(); await load(); setNotice('Dashboard saved.');
        });
      }}>
        <fieldset disabled={busy}>
          <legend>{revision === undefined ? 'Create dashboard' : 'Update dashboard'}</legend>
          <label className="field">Dashboard key<input required maxLength={128} readOnly={revision !== undefined} value={id} onChange={(e) => setId(e.target.value)} /></label>
          <label className="field">Dashboard name<input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
          {kinds.map((kind) => <label key={kind}><input type="checkbox" checked={widgets.includes(kind)} onChange={(e) => setWidgets((current) => e.target.checked ? [...current, kind] : current.filter((value) => value !== kind))} />{kind}</label>)}
          <Button type="submit" disabled={!widgets.length}>Save dashboard</Button>
          <Button type="button" onClick={reset}>Clear form</Button>
        </fieldset>
      </form>
    </section>
  );
}
