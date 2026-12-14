import { useRef, useState } from 'react';
import { SandboxPanel } from './SandboxPanel.js';
import { MachinePanel } from './MachinePanel.js';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card } from '@saplings/murphi-ui';
import { RequireSession } from '../../app/RequireSession.js';
import { post, useStarterFetch } from '../../lib/api.js';
import { currentSessionGeneration } from '../../core/session-generation.js';
import { dashboardMetrics } from '../../../../../_shared/packages/domain/dashboard.mjs';
import { dashboardProfile } from './dashboard-profile.js';

const path = '/api/starter/category';
type Field = { key: string; label: string; type: 'text' | 'integer'; sample: string | number };
type Schema = {
  title: string;
  fields: Field[];
  canWrite: boolean;
  canReview: boolean;
  reviewTransitions: Record<string, string[]>;
  transitions: Record<string, string[]>;
};
type Item = { id: string; result: Record<string, unknown>; createdAt: string };

function Application() {
  const { data: schema, error } = useStarterFetch<Schema>(path + '/schema');
  const records = useStarterFetch<Item[]>(path + '/records');
  const cache = useQueryClient();
  const pending = useRef<{ input: string; key: string; generation: number } | undefined>(undefined);
  const submit = useMutation({
    mutationFn: async (input: Record<string, unknown>) => {
      const serialized = JSON.stringify(input);
      const generation = currentSessionGeneration();
      if (pending.current?.input !== serialized || pending.current.generation !== generation)
        pending.current = { input: serialized, key: crypto.randomUUID(), generation };
      const result = await post<Item>(path + '/records', input, {
        'Idempotency-Key': pending.current.key,
      });
      return { result, generation };
    },
    onSuccess: async ({ generation }) => {
      if (generation !== currentSessionGeneration()) return;
      pending.current = undefined;
      await cache.invalidateQueries({ queryKey: ['starter', path + '/records'] });
    },
  });
  const transitionKeys = useRef(new Map<string, string>());
  const transition = useMutation({
    mutationFn: async (input: { id: string; from: string; to: string }) => {
      const fingerprint = JSON.stringify(input);
      const key = transitionKeys.current.get(fingerprint) ?? crypto.randomUUID();
      transitionKeys.current.set(fingerprint, key);
      const generation = currentSessionGeneration();
      await post(path + '/transition', input, { 'Idempotency-Key': key });
      transitionKeys.current.delete(fingerprint);
      return generation;
    },
    onSuccess: async (generation) => {
      if (generation === currentSessionGeneration()) {
        await cache.invalidateQueries({ queryKey: ['starter', path + '/records'] });
        await cache.invalidateQueries({ queryKey: ['starter', path + '/reviews'] });
      }
    },
  });
  const [statusFilter, setStatusFilter] = useState('all');
  const counts = new Map<string, number>();
  for (const record of records.data ?? []) {
    const status = String(record.result.status ?? 'generated');
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const visible = (records.data ?? []).filter(
    (record) =>
      statusFilter === 'all' || String(record.result.status ?? 'generated') === statusFilter,
  );
  return (
    <section className="capability-card">
      <h1>{dashboardProfile?.title ?? schema?.title ?? 'Application'}</h1>
      {(error || records.error) && <p role="alert">{error || records.error}</p>}
      {schema?.canWrite && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            submit.mutate(
              Object.fromEntries(
                schema.fields.map(({ key, type }) => [
                  key,
                  type === 'integer' ? Number(form.get(key)) : String(form.get(key) ?? ''),
                ]),
              ),
            );
          }}
        >
          {schema.fields.map(({ key, label, type, sample }) => (
            <label className="catalog-search" key={key}>
              {label}
              <input
                name={key}
                required
                disabled={submit.isPending}
                defaultValue={sample}
                type={type === 'integer' ? 'number' : 'text'}
                min={type === 'integer' ? 0 : undefined}
                step={type === 'integer' ? 1 : undefined}
                maxLength={2000}
              />
            </label>
          ))}
          <Button type="submit" disabled={submit.isPending}>
            Submit
          </Button>
          {submit.isError && (
            <p role="alert">Could not save the request. Retry to reuse the operation key.</p>
          )}
        </form>
      )}
      <h2>My records</h2>
      <p>Summary of up to 100 loaded owner-scoped records; not lifetime totals.</p>
      {records.isPending && <p role="status">Loading records…</p>}
      {records.data && (
        <>
          <div className="capability-grid" aria-label="Loaded records by status">
            <Card>
              <h3>Total loaded</h3>
              <p>{records.data.length}</p>
            </Card>
            {dashboardProfile &&
              dashboardMetrics(dashboardProfile, records.data).map(({ label, value }) => (
                <Card key={label}>
                  <h3>{label}</h3>
                  <p>{value === null ? 'Unavailable' : value.toLocaleString()}</p>
                </Card>
              ))}
            {[...counts].map(([status, count]) => (
              <Card key={status}>
                <h3>{status.replaceAll('_', ' ')}</h3>
                <p>{count}</p>
              </Card>
            ))}
          </div>
          <label className="catalog-search">
            Filter by status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {[
                ...new Set([...counts.keys(), ...(statusFilter === 'all' ? [] : [statusFilter])]),
              ].map((status) => (
                <option key={status} value={status}>
                  {status.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <p role="status">{visible.length} matching records</p>
        </>
      )}
      {transition.isError && (
        <p role="alert">Could not change status. Refresh or retry the operation.</p>
      )}
      {visible.map((item) => (
        <Card key={item.id}>
          <p>{item.createdAt}</p>
          <dl>
            {Object.entries(item.result).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
          </dl>
          {schema?.canWrite &&
            (schema.transitions[String(item.result.status)] ?? []).map((to) => (
              <Button
                key={to}
                disabled={transition.isPending}
                onClick={() =>
                  transition.mutate({ id: item.id, from: String(item.result.status), to })
                }
              >
                {to.replaceAll('_', ' ')}
              </Button>
            ))}
        </Card>
      ))}
      {records.data?.length === 0 && <p>No records yet.</p>}
      {schema?.canReview && (
        <ReviewQueue
          transitions={schema.reviewTransitions}
          busy={transition.isPending}
          decide={transition.mutate}
        />
      )}
    </section>
  );
}

function ReviewQueue({
  transitions,
  busy,
  decide,
}: {
  transitions: Record<string, string[]>;
  busy: boolean;
  decide: (input: { id: string; from: string; to: string }) => void;
}) {
  const queue = useStarterFetch<Item[]>(path + '/reviews');
  return (
    <section aria-label="Independent review queue">
      <h2>Independent review queue</h2>
      {queue.error && <p role="alert">{queue.error}</p>}
      {queue.isPending && <p role="status">Loading review queue…</p>}
      {queue.data?.length === 0 && <p>No requests awaiting review.</p>}
      {queue.data?.map((item) => (
        <Card key={item.id}>
          <dl>
            {Object.entries(item.result).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{String(value)}</dd>
              </div>
            ))}
          </dl>
          {(transitions[String(item.result.status)] ?? []).map((to) => (
            <Button
              key={to}
              disabled={busy}
              onClick={() => decide({ id: item.id, from: String(item.result.status), to })}
            >
              {to}
            </Button>
          ))}
        </Card>
      ))}
    </section>
  );
}

export function CategoryPage() {
  return (
    <RequireSession>
      <Application />
      <SandboxPanel />
      <MachinePanel />
    </RequireSession>
  );
}
