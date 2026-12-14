import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import type { Request } from '../configuration/RemoteConfig.js';

type State = 'draft' | 'running' | 'paused' | 'archived';
type Policy = {
  enabled: boolean;
  maxClaimsPerReferrer: number;
  expiresAt: number;
  revision: number;
};
type Campaign = {
  id: string;
  name: string;
  state: State;
  revision: number;
  referral: Policy | null;
};
const allowed: Record<State, State[]> = {
  draft: ['running', 'archived'],
  running: ['paused'],
  paused: ['running', 'archived'],
  archived: [],
};

export function GrowthManagement({ request }: { request: Request }) {
  const [rows, setRows] = useState<Campaign[]>();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Campaign>();
  const [enabled, setEnabled] = useState(false);
  const [limit, setLimit] = useState(1);
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => setRows(await request<Campaign[]>('/miner', { action: 'growth-list' }));
  async function run(work: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  function edit(row: Campaign) {
    setSelected(row);
    setEnabled(row.referral?.enabled ?? false);
    setLimit(row.referral?.maxClaimsPerReferrer ?? 1);
    setExpiry(row.referral ? new Date(row.referral.expiresAt).toISOString().slice(0, 16) : '');
  }
  return (
    <section className="panel" aria-label="Growth campaign management">
      <h2>Growth campaigns and referral policies</h2>
      <p>
        Manage scoped campaigns and referral eligibility. Rewards and provider delivery are
        separate.
      </p>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy} onClick={() => void run(load)}>
        Load campaigns
      </Button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await request('/miner', { action: 'growth-create', id, name });
            setId('');
            setName('');
            await load();
          });
        }}
      >
        <fieldset disabled={busy}>
          <legend>Create campaign draft</legend>
          <label className="field">
            Campaign ID
            <input
              value={id}
              onChange={(event) => setId(event.target.value)}
              required
              maxLength={128}
            />
          </label>
          <label className="field">
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
            />
          </label>
          <Button type="submit">Create draft</Button>
        </fieldset>
      </form>
      {rows?.map((row) => (
        <div key={row.id}>
          <p>
            {row.name} · {row.state} · revision {row.revision}
          </p>
          {allowed[row.state].map((state) => (
            <Button
              key={state}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await request('/miner', {
                    action: 'growth-transition',
                    id: row.id,
                    revision: row.revision,
                    state,
                  });
                  setSelected(undefined);
                  await load();
                })
              }
            >
              {state === 'running' ? 'Launch or resume' : state === 'paused' ? 'Pause' : 'Archive'}
            </Button>
          ))}
          {row.state !== 'archived' && (
            <Button disabled={busy} onClick={() => edit(row)}>
              Edit referral policy
            </Button>
          )}
          {row.referral && (
            <p>
              Referrals {row.referral.enabled ? 'enabled' : 'disabled'} · Limit{' '}
              {row.referral.maxClaimsPerReferrer} per referrer · Expires{' '}
              {new Date(row.referral.expiresAt).toISOString()}
            </p>
          )}
        </div>
      ))}
      {selected && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await request('/miner', {
                action: 'growth-referral-policy',
                id: selected.id,
                revision: selected.referral?.revision ?? 0,
                policy: {
                  enabled,
                  maxClaimsPerReferrer: limit,
                  expiresAt: Date.parse(expiry + 'Z'),
                },
              });
              setSelected(undefined);
              await load();
            });
          }}
        >
          <fieldset disabled={busy}>
            <legend>Referral policy: {selected.name}</legend>
            <label>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              Enabled
            </label>
            <label className="field">
              Maximum claims per referrer
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
              />
            </label>
            <label className="field">
              Expiry (UTC)
              <input
                type="datetime-local"
                required
                value={expiry}
                onChange={(event) => setExpiry(event.target.value)}
              />
            </label>
            <Button type="submit">Save referral policy</Button>
            <Button type="button" onClick={() => setSelected(undefined)}>
              Cancel
            </Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
