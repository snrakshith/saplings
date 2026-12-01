import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../api.js';
import { FormError } from '../forms/FormError.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Snapshot = {
  environment?: string;
  columns?: string[];
  items?: Record<string, unknown>[];
  next?: string;
  active?: boolean;
  revision?: number | null;
  limit?: number | null;
};
const sections = [
  ['health', 'Service health'],
  ['billing', 'Billing quota'],
  ['plans', 'Plans'],
  ['subscriptions', 'Subscriptions'],
  ['payments', 'Payments'],
  ['jobs', 'Durable jobs'],
  ['outbox', 'Outbox'],
  ['notifications', 'Delivery receipts'],
  ['audit', 'Audit history'],
  ['governance', 'Data governance'],
] as const;

export function Operations({ request }: { request: Request }) {
  const [section, setSection] = useState<string>('health');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quota, setQuota] = useState('');
  const [reason, setReason] = useState('');
  const [confirmRelease, setConfirmRelease] = useState(false);
  async function load(nextSection = section, cursor?: string) {
    setBusy(true);
    setError('');
    setSnapshot(undefined);
    try {
      setSnapshot(
        await request<Snapshot>(
          '/operations/' + nextSection + (cursor ? '?before=' + encodeURIComponent(cursor) : ''),
        ),
      );
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  async function mutate(input: unknown) {
    setBusy(true);
    setError('');
    try {
      await request('/operations/' + section, input);
      setReason('');
      setQuota('');
      setConfirmRelease(false);
      await load();
    } catch (error) {
      setError(message(error));
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Application operations</h2>
      <p>
        Live target data, not onboarding drafts. Access depends on your application operator
        permissions.
      </p>
      <label className="field">
        Operational area
        <select
          value={section}
          disabled={busy}
          onChange={(event) => {
            setSection(event.target.value);
            setReason('');
            setQuota('');
            setConfirmRelease(false);
            void load(event.target.value);
          }}
        >
          {sections.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <Button type="button" disabled={busy} onClick={() => void load()}>
        Refresh live data
      </Button>
      {busy && <p role="status">Loading application data…</p>}
      <FormError error={error} />
      {snapshot && (
        <>
          <p>
            Target environment: <strong>{snapshot.environment ?? 'Not reported'}</strong>
          </p>
          {snapshot.items && snapshot.columns ? (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead>
                    <tr>
                      {snapshot.columns.map((column) => (
                        <th key={column}>{column}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.items.map((row, index) => (
                      <tr key={String(row.id ?? index)}>
                        {snapshot.columns!.map((column) => (
                          <td key={column}>{String(row[column] ?? '—')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {snapshot.items.length === 0 && <p>No records in this page.</p>}
              {snapshot.next && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void load(section, snapshot.next)}
                >
                  Next page
                </Button>
              )}
            </>
          ) : (
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {JSON.stringify(snapshot, null, 2)}
            </pre>
          )}
          {section === 'notifications' && (
            <p>
              Only recorded, verified provider receipts are shown. An empty page does not mean no
              notifications were sent.
            </p>
          )}
          {section === 'billing' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (/^\d+$/.test(quota)) void mutate({ limit: Number(quota) });
              }}
            >
              <label className="field">
                New monthly quota
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={quota}
                  onChange={(event) => setQuota(event.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy}>
                Update quota
              </Button>
            </form>
          )}
          {section === 'governance' &&
            (snapshot.active ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (confirmRelease && snapshot.revision)
                    void mutate({ action: 'release', revision: snapshot.revision });
                }}
              >
                <label>
                  <input
                    type="checkbox"
                    checked={confirmRelease}
                    onChange={(event) => setConfirmRelease(event.target.checked)}
                  />{' '}
                  Request release of the current legal hold
                </label>
                <p>Release requires a distinct authorized reviewer and the current revision.</p>
                <Button type="submit" disabled={busy || !confirmRelease}>
                  Release hold
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void mutate({ action: 'hold', reason });
                }}
              >
                <label className="field">
                  Legal hold reason
                  <input
                    required
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
                <Button type="submit" disabled={busy}>
                  Place legal hold
                </Button>
              </form>
            ))}
        </>
      )}
    </section>
  );
}
