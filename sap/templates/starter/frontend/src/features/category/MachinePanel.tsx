import { useState } from 'react';
import { Button, Card } from '@saplings/murphi-ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post, useStarterFetch } from '../../lib/api.js';

const path = '/api/starter/machine';
type Key = { id: string; name: string; scopes: string[]; expiresAt: string; revoked: boolean };
export function MachinePanel() {
  const state = useStarterFetch<{
    enabled: boolean;
    keys: Key[];
    usage: {
      period: string;
      quantity: number;
      limit: number | null;
      remaining: number | null;
    } | null;
  }>(path);
  const cache = useQueryClient();
  const [name, setName] = useState('Integration key');
  const create = useMutation({
    mutationFn: () => post<{ id: string; secret: string }>(path + '/keys', { name }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['starter', path] }),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => post(path + '/revoke', { id }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['starter', path] }),
  });
  if (!state.data?.enabled) return null;
  return (
    <section className="capability-card">
      <h2>Machine API credentials</h2>
      <div className="capability-grid" aria-label="API usage and credentials">
        <Card>
          <h3>Active keys</h3>
          <p>
            {
              state.data.keys.filter(
                (key) => !key.revoked && Date.parse(key.expiresAt) > Date.now(),
              ).length
            }
          </p>
        </Card>
        {state.data.usage && (
          <>
            <Card>
              <h3>Requests in {state.data.usage.period}</h3>
              <p>{state.data.usage.quantity}</p>
            </Card>
            <Card>
              <h3>Remaining quota</h3>
              <p>{state.data.usage.remaining ?? 'Not configured'}</p>
            </Card>
          </>
        )}
      </div>
      <p>
        30-day scoped keys for GET and POST /api/v1/usage. Store the secret securely; it is shown
        once.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <label>
          Key name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
          />
        </label>
        <Button type="submit" disabled={create.isPending}>
          Create scoped key
        </Button>
      </form>
      {create.data && (
        <>
          <p role="status">Copy this secret now.</p>
          <code>{create.data.secret}</code>
          <Button onClick={() => create.reset()}>Hide secret</Button>
        </>
      )}
      {(create.isError || revoke.isError) && <p role="alert">Key operation failed.</p>}
      <ul>
        {state.data.keys.map((key) => (
          <li key={key.id}>
            {key.name} — {key.revoked ? 'Revoked' : key.expiresAt}{' '}
            {!key.revoked && (
              <Button disabled={revoke.isPending} onClick={() => revoke.mutate(key.id)}>
                Revoke
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
