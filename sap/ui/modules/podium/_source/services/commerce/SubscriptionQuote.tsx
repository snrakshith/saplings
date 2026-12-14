import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export function SubscriptionQuote({ request }: { request: Request }) {
  const [subscription, setSubscription] = useState('');
  const [plan, setPlan] = useState('');
  const [id, setId] = useState('');
  const [digest, setDigest] = useState('');
  const [result, setResult] = useState<Record<string, unknown>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function inspect() {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const row = await request<Record<string, unknown>>('/operations/subscription-quote-inspect', {
        id,
      });
      setResult(row);
      setDigest(String(row.digest));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function run(approve: boolean) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const row = await request<Record<string, unknown>>(
        approve ? '/operations/subscription-quote-approval' : '/operations/subscription-quote',
        approve ? { id, digest } : { id: subscription, planId: plan },
      );
      setResult(row);
      if (!approve) {
        setId(String(row.id));
        setDigest(String(row.digest));
      }
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h4>Subscription change quote</h4>
      <p>
        Uses the current recurring schedule; expires in at most five minutes. Approval requires a
        different operator and does not charge or apply a plan change.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void run(false);
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Subscription ID
            <input
              required
              maxLength={200}
              value={subscription}
              onChange={(event) => setSubscription(event.target.value)}
            />
          </label>
          <label className="field">
            Target plan ID
            <input
              required
              maxLength={200}
              value={plan}
              onChange={(event) => setPlan(event.target.value)}
            />
          </label>
          <Button type="submit">Create quote</Button>
        </fieldset>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && window.confirm('Approve the reviewed quote without applying it?'))
            void run(true);
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Reviewed quote ID
            <input
              required
              maxLength={200}
              value={id}
              onChange={(event) => setId(event.target.value)}
            />
          </label>
          <label className="field">
            Reviewed quote digest
            <input
              required
              pattern="[a-f0-9]{64}"
              value={digest}
              onChange={(event) => setDigest(event.target.value)}
            />
          </label>
          <Button type="button" disabled={!id} onClick={() => void inspect()}>
            Inspect persisted quote
          </Button>
          <Button type="submit">Approve quote</Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {result && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
}
