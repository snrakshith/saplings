import { useState } from 'react';
import { downloadAnalytics } from '../download-analytics.js';
import { Button } from '@saplings/murphi-ui';
import { utcWindow } from '../product-window.mjs';
import { message } from '../../api.js';
import type { Request } from '../configuration/RemoteConfig.js';

const day = 86400000;
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const kinds = ['dau', 'wau', 'mau', 'activation', 'volume'] as const;
type Widget = (typeof kinds)[number];
type Dashboard = { id: string; name: string; owner: string; widgets: Widget[]; revision: number };
type Page = { items: Dashboard[]; next: string | null };
type Metrics = {
  dau: number;
  wau: number;
  mau: number;
  completeWindows: Record<'dau' | 'wau' | 'mau', boolean>;
  activation: { signups: number; activated: number; rate: number | null };
  daily: { date: string; volume: number; active: number }[];
};

type Health = { observedAt: number; lastAcceptedAt: number | null; freshness: string };
type Retention = {
  cohort: number;
  cohortStart: number;
  cohortEnd: number;
  observedThrough: number;
  days: { day: number; users: number | null; rate: number | null }[];
};

export function ProductAnalytics({ request }: { request: Request }) {
  const [from, setFrom] = useState(() => date(Date.now() - 30 * day));
  const [through, setThrough] = useState(() => date(Date.now() - day));
  const [campaigns, setCampaigns] = useState<{
    attributionDays: number;
    unattributed: number;
    campaigns: { source: string; medium: string; touches: number; conversions: number }[];
    coupons: {
      code: string;
      redemptions: number;
      uniqueRedeemers: number;
      conversions: number;
      conversionRate: number | null;
    }[];
  }>();
  const [attributionDays, setAttributionDays] = useState(7);
  const [metrics, setMetrics] = useState<Metrics>();
  const [health, setHealth] = useState<Health>();
  const [retention, setRetention] = useState<Retention>();
  const [selectedDashboard, setSelectedDashboard] = useState<Dashboard>();
  const selected = selectedDashboard?.widgets ?? kinds;
  const [revenue, setRevenue] = useState<{
    capturedAt: string;
    currencies: { currency: string; openMinor: number; paidMinor: number }[];
  }>();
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
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function fetchMetrics() {
    setMetrics(undefined);
    setRetention(undefined);
    const range = utcWindow(from, through);
    const next = await request<Metrics>('/miner', { action: 'product-metrics', ...range });
    setMetrics(next);
    setRetention(await request<Retention>('/miner', { action: 'product-retention', ...range }));
  }
  function reset() {
    setId('');
    setName('');
    setWidgets([...kinds]);
    setRevision(undefined);
  }
  return (
    <section className="panel" aria-label="Product analytics">
      <h2>Product analytics and saved dashboards</h2>
      <p>Versioned product events. Aggregates only; no raw subject identifiers.</p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <section aria-label="Event stream health">
        <h3>Event stream health</h3>
        <Button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setHealth(undefined);
              setHealth(await request<Health>('/miner', { action: 'product-health' }));
            })
          }
        >
          Refresh event health
        </Button>
        {health && (
          <p role="status">
            {health.freshness} · last accepted:{' '}
            {health.lastAcceptedAt === null
              ? 'Unknown (no retained receipt)'
              : new Date(health.lastAcceptedAt).toISOString()}{' '}
            · checked {new Date(health.observedAt).toISOString()}
          </p>
        )}
        <p>
          Recent means within one hour. No receipt is not proof of failure; this is not provider
          uptime.
        </p>
      </section>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            setSelectedDashboard(undefined);
            await fetchMetrics();
          });
        }}
      >
        <fieldset disabled={busy}>
          <legend>Report window (UTC)</legend>
          <p>Completed UTC calendar days only, up to 90 retained days.</p>
          {[7, 30, 60].map((days) => (
            <Button
              key={days}
              type="button"
              onClick={() => {
                setFrom(date(Date.now() - days * day));
                setThrough(date(Date.now() - day));
                setMetrics(undefined);
                setRetention(undefined);
                setCampaigns(undefined);
              }}
            >
              Last {days} days
            </Button>
          ))}
          <label className="field">
            Start day
            <input
              type="date"
              required
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setMetrics(undefined);
                setRetention(undefined);
                setCampaigns(undefined);
              }}
            />
          </label>
          <label className="field">
            Through day
            <input
              type="date"
              required
              value={through}
              onChange={(e) => {
                setThrough(e.target.value);
                setMetrics(undefined);
                setRetention(undefined);
                setCampaigns(undefined);
              }}
            />
          </label>
          <Button type="submit">Run product metrics</Button>
        </fieldset>
      </form>
      {metrics && (
        <>
          <h3>{selectedDashboard?.name ?? 'All product KPIs'}</h3>
          <dl>
            {(['dau', 'wau', 'mau'] as const)
              .filter((kind) => selected.includes(kind))
              .map((kind) => (
                <div key={kind}>
                  <dt>{kind.toUpperCase()}</dt>
                  <dd>
                    {metrics[kind]}
                    {!metrics.completeWindows[kind] && ' (partial window)'}
                  </dd>
                </div>
              ))}
            {selected.includes('activation') && (
              <>
                <dt>Activation</dt>
                <dd>
                  {metrics.activation.activated} / {metrics.activation.signups} (
                  {metrics.activation.rate === null
                    ? 'No signups'
                    : (metrics.activation.rate * 100).toFixed(1) + '%'}
                  )
                </dd>
              </>
            )}
          </dl>
          {selected.includes('volume') && (
            <table>
              <caption>UTC daily activity and volume</caption>
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Events</th>
                  <th>Active users</th>
                </tr>
              </thead>
              <tbody>
                {metrics.daily.map((row) => (
                  <tr key={row.date}>
                    <th scope="row">{row.date}</th>
                    <td>{row.volume}</td>
                    <td>{row.active}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      {retention && (
        <section aria-label="Product retention">
          <h3>Signup retention curve</h3>
          <p>
            Cohort: {date(retention.cohortStart)} UTC ({retention.cohort} signups). Active users on
            each day since signup; observations end before {date(retention.observedThrough)} UTC.
            Missing follow-up is not zero retention.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <svg
              viewBox="0 0 320 120"
              role="img"
              aria-label="Retention curve by day"
              style={{ width: '100%', minWidth: 0, maxWidth: 500 }}
            >
              {retention.days
                .filter((p) => p.rate !== null)
                .map((p) => (
                  <circle
                    key={p.day}
                    cx={10 + p.day * 10}
                    cy={110 - (p.rate ?? 0) * 100}
                    r="3"
                    fill="currentColor"
                  />
                ))}
            </svg>
          </div>
          <table>
            <caption>Retention by elapsed UTC day</caption>
            <thead>
              <tr>
                <th>Day</th>
                <th>Returning users</th>
                <th>Rate</th>
              </tr>
            </thead>
            <tbody>
              {retention.days.map((p) => (
                <tr key={p.day}>
                  <th scope="row">{p.day}</th>
                  <td>{p.users ?? 'Not observed'}</td>
                  <td>
                    {p.rate === null
                      ? p.users === null
                        ? 'Not observed'
                        : 'No cohort'
                      : (p.rate * 100).toFixed(1) + '%'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <Button type="button" onClick={() => setSelectedDashboard(undefined)}>
        Show all KPI widgets
      </Button>
      <h3>Billing aggregate</h3>
      <p>
        Lifetime open and paid invoice totals in currency minor units. Not net revenue, cash
        settlement or a metric for the selected analytics window. Requires billing read permission.
      </p>
      <Button
        disabled={busy}
        onClick={() =>
          void run(async () => {
            setRevenue(undefined);
            setRevenue(await request('/operations/revenue-metric', {}));
          })
        }
      >
        Load invoice totals
      </Button>
      {revenue && (
        <>
          <p>Captured {revenue.capturedAt}</p>
          <table>
            <caption>Invoice totals by currency</caption>
            <thead>
              <tr>
                <th>Currency</th>
                <th>Open (minor units)</th>
                <th>Paid (minor units)</th>
              </tr>
            </thead>
            <tbody>
              {revenue.currencies.map((row) => (
                <tr key={row.currency}>
                  <th scope="row">{row.currency}</th>
                  <td>{row.openMinor}</td>
                  <td>{row.paidMinor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>Campaign and coupon telemetry</h3>
      <p>Last touch within the report window; not a financial ledger or proof of payment.</p>
      <label className="field">
        Attribution days
        <input
          type="number"
          min={1}
          max={30}
          value={attributionDays}
          onChange={(e) => {
            setAttributionDays(Number(e.target.value));
            setCampaigns(undefined);
          }}
        />
      </label>
      <Button
        disabled={
          busy || !Number.isInteger(attributionDays) || attributionDays < 1 || attributionDays > 30
        }
        onClick={() =>
          void run(async () => {
            setCampaigns(undefined);
            setCampaigns(
              await request('/miner', {
                action: 'product-campaigns',
                ...utcWindow(from, through),
                attributionDays,
              }),
            );
          })
        }
      >
        Run campaign analytics
      </Button>
      {campaigns && (
        <>
          <p>Unattributed conversions: {campaigns.unattributed}</p>
          <table>
            <caption>Campaign attribution</caption>
            <thead>
              <tr>
                <th>Source</th>
                <th>Medium</th>
                <th>Touches</th>
                <th>Conversions</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.campaigns.map((row) => (
                <tr key={row.source + ':' + row.medium}>
                  <td>{row.source}</td>
                  <td>{row.medium}</td>
                  <td>{row.touches}</td>
                  <td>{row.conversions}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table>
            <caption>Coupon telemetry</caption>
            <thead>
              <tr>
                <th>Code</th>
                <th>Redemptions</th>
                <th>Unique redeemers</th>
                <th>Conversions</th>
                <th>Rate</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.coupons.map((row) => (
                <tr key={row.code}>
                  <td>{row.code}</td>
                  <td>{row.redemptions}</td>
                  <td>{row.uniqueRedeemers}</td>
                  <td>{row.conversions}</td>
                  <td>
                    {row.conversionRate === null
                      ? '—'
                      : (row.conversionRate * 100).toFixed(1) + '%'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>Saved dashboard definitions</h3>
      <p>
        Definitions are private to the signed-in runtime operator. Saving requires Miner admin
        permission.
      </p>
      <Button disabled={busy} onClick={() => void run(() => load())}>
        Load dashboards
      </Button>
      {page && !page.items.length && <p>No saved dashboards.</p>}
      {page?.items.map((row) => (
        <div key={row.id}>
          <p>
            {row.name} · {row.widgets.join(', ')} · revision {row.revision}
          </p>
          <Button type="button" disabled={busy} onClick={() => setSelectedDashboard(row)}>
            View saved dashboard
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setSelectedDashboard(row);
                await fetchMetrics();
              })
            }
          >
            Run saved dashboard
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const snapshot = await request('/miner', {
                  action: 'product-dashboard-export',
                  id: row.id,
                  ...utcWindow(from, through),
                });
                downloadAnalytics('dashboard-snapshot.json', snapshot);
              })
            }
          >
            Export dashboard snapshot
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              setId(row.id);
              setName(row.name);
              setWidgets(row.widgets);
              setRevision(row.revision);
            }}
          >
            Edit dashboard
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!window.confirm('Delete this saved dashboard definition?')) return;
              void run(async () => {
                await request('/miner', {
                  action: 'product-dashboard-delete',
                  id: row.id,
                  revision: row.revision,
                });
                if (selectedDashboard?.id === row.id) {
                  setSelectedDashboard(undefined);
                  setMetrics(undefined);
                  setRetention(undefined);
                }
                reset();
                await load();
                setNotice('Dashboard deleted.');
              });
            }}
          >
            Delete dashboard
          </Button>
        </div>
      ))}
      {page?.next && (
        <Button disabled={busy} onClick={() => void run(() => load(page.next!))}>
          Next dashboards
        </Button>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await request('/miner', {
              action:
                revision === undefined ? 'product-dashboard-create' : 'product-dashboard-update',
              dashboard: { id, name, widgets },
              revision,
            });
            setSelectedDashboard(undefined);
            setMetrics(undefined);
            setRetention(undefined);
            reset();
            await load();
            setNotice('Dashboard saved.');
          });
        }}
      >
        <fieldset disabled={busy}>
          <legend>{revision === undefined ? 'Create dashboard' : 'Update dashboard'}</legend>
          <label className="field">
            Dashboard key
            <input
              required
              maxLength={128}
              readOnly={revision !== undefined}
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
          </label>
          <label className="field">
            Dashboard name
            <input
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {kinds.map((kind) => (
            <label key={kind}>
              <input
                type="checkbox"
                checked={widgets.includes(kind)}
                onChange={(e) =>
                  setWidgets((current) =>
                    e.target.checked
                      ? [...current, kind]
                      : current.filter((value) => value !== kind),
                  )
                }
              />
              {kind}
            </label>
          ))}
          <Button type="submit" disabled={!widgets.length}>
            Save dashboard
          </Button>
          <Button type="button" onClick={reset}>
            Clear form
          </Button>
        </fieldset>
      </form>
    </section>
  );
}
