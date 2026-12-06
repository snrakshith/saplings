import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
type Snapshot = {
  catalog?: {
    model: string;
    provider: string;
    availability: string;
    fallbackConfigured: boolean;
  }[];
  usage?: {
    inputTokens: number;
    outputTokens: number;
    completed: number;
    averageLatencyMs: number | null;
    estimatedCost: { currency: string; micros: number } | null;
  };
  guardrails?: Record<string, unknown>;
  canReviseBudget?: boolean;
  revision?: number | null;
  limit?: number | null;
  hostLimit?: number;
};
export function AIGovernance({
  snapshot,
  busy,
  submit,
}: {
  snapshot: Snapshot;
  busy: boolean;
  submit: (input: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('');
  const [availability, setAvailability] = useState('');
  const [limit, setLimit] = useState('');
  const [review, setReview] = useState(false);
  const rows = (snapshot.catalog ?? []).filter(
    (row) =>
      (!provider || row.provider === provider) &&
      (!availability || row.availability === availability) &&
      row.model.toLowerCase().includes(query.toLowerCase()),
  );
  const usage = snapshot.usage;
  return (
    <section aria-label="AI governance">
      <h3>Configured model catalog</h3>
      <label className="field">
        Filter models
        <input value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label className="field">
        Provider
        <select value={provider} onChange={(e) => setProvider(e.target.value)}>
          <option value="">All</option>
          {[...new Set(snapshot.catalog?.map((r) => r.provider) ?? [])].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Availability
        <select value={availability} onChange={(e) => setAvailability(e.target.value)}>
          <option value="">All</option>
          <option value="configured">Configured / not probed</option>
          <option value="available">Ready</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </label>
      <ul>
        {rows.map((r) => (
          <li key={r.provider + ':' + r.model}>
            {r.model} · {r.provider} · {r.availability} (not a live health claim) · fallback{' '}
            {r.fallbackConfigured ? 'configured' : 'none'}
          </li>
        ))}
      </ul>
      {!rows.length && <p>No matching models.</p>}
      {usage && (
        <section>
          <h4>Monthly confirmed usage</h4>
          <p>
            Input tokens: {usage.inputTokens} · Output tokens: {usage.outputTokens} · Completed:{' '}
            {usage.completed}
          </p>
          <p>
            Average latency:{' '}
            {usage.averageLatencyMs === null ? 'Unavailable' : usage.averageLatencyMs + ' ms'}
          </p>
          <p>
            Estimated cost (recorded post-instrumentation usage, shared host rate):{' '}
            {usage.estimatedCost
              ? usage.estimatedCost.micros + ' micro ' + usage.estimatedCost.currency
              : 'No configured rate card'}
            . Ambiguous reservations are not confirmed usage.
          </p>
        </section>
      )}
      <details>
        <summary>Review effective guardrail configuration</summary>
        <pre>{JSON.stringify(snapshot.guardrails, null, 2)}</pre>
        <p>Host policy preview; no changes are applied here.</p>
        <label>
          <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} /> I
          have reviewed the effective limits and retry policy.
        </label>
      </details>
      {snapshot.canReviseBudget && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (review && window.confirm('Apply this monthly budget revision?'))
              submit({
                action: 'budget-revision',
                expectedRevision: snapshot.revision ?? 0,
                limit: Number(limit),
              });
          }}
        >
          <h4>Revise monthly budget</h4>
          <p>
            Revision {snapshot.revision ?? 0} · current {snapshot.limit} · host ceiling{' '}
            {snapshot.hostLimit}
          </p>
          <label className="field">
            Monthly token limit
            <input
              type="number"
              required
              min={1}
              max={snapshot.hostLimit}
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy || !review || !limit}>
            Apply budget revision
          </Button>
        </form>
      )}
    </section>
  );
}
