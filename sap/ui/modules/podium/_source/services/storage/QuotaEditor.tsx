import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function QuotaEditor({
  request,
  onSaved,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  onSaved: () => void;
}) {
  const [metric, setMetric] = useState('');
  const [period, setPeriod] = useState('monthly');
  const [expected, setExpected] = useState('');
  const [expectedRevision, setExpectedRevision] = useState('');
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        if (
          !/^\d+$/.test(limit) ||
          (expected && !/^\d+$/.test(expected)) ||
          (expectedRevision && !/^\d+$/.test(expectedRevision)) ||
          Boolean(expected) !== Boolean(expectedRevision)
        ) {
          setError(
            'Enter both the current limit and revision, or leave both blank to create a quota.',
          );
          return;
        }
        setBusy(true);
        setError('');
        try {
          await request('/operations/quotas', {
            metric,
            period,
            expected: expected === '' ? null : Number(expected),
            expectedRevision: expectedRevision === '' ? null : Number(expectedRevision),
            limit: Number(limit),
          });
          onSaved();
        } catch (cause) {
          setError(message(cause));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Update an explicit usage quota</h3>
      <p>
        Copy the current limit and revision from the quota inventory. Leave both blank only to
        create a quota. Lowering a quota does not erase usage.
      </p>
      <fieldset disabled={busy}>
        <label className="field">
          Metric
          <input
            required
            maxLength={100}
            value={metric}
            onChange={(event) => setMetric(event.target.value)}
          />
        </label>
        <label className="field">
          Period
          <input
            required
            maxLength={100}
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          />
        </label>
        <label className="field">
          Expected current limit
          <input
            type="number"
            min={0}
            step={1}
            value={expected}
            onChange={(event) => setExpected(event.target.value)}
          />
        </label>
        <label className="field">
          Expected current revision
          <input
            type="number"
            min={0}
            step={1}
            value={expectedRevision}
            onChange={(event) => setExpectedRevision(event.target.value)}
          />
        </label>
        <label className="field">
          New limit
          <input
            required
            type="number"
            min={0}
            step={1}
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </label>
        <Button type="submit">Save quota</Button>
      </fieldset>
      <FormError error={error} />
    </form>
  );
}
