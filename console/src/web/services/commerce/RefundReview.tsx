import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';
type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export function RefundReview({ request }: { request: Request }) {
  const [paymentId, setPaymentId] = useState(''),
    [amount, setAmount] = useState(''),
    [id, setId] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [result, setResult] = useState<Record<string, unknown>>();
  async function run(action: string) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const row = await request<Record<string, unknown>>(
        '/operations/refund-review',
        action === 'propose' ? { action, paymentId, amountMinor: Number(amount) } : { action, id },
      );
      setResult(row);
      if (action === 'propose') setId(String(row.id));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h4>Refund review</h4>
      <p>
        Propose a refund against a verified captured payment. A different operator must inspect,
        approve and explicitly execute it. Amounts are integer minor units.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void run('propose');
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Payment reference
            <input
              required
              maxLength={200}
              value={paymentId}
              onChange={(event) => setPaymentId(event.target.value)}
            />
          </label>
          <label className="field">
            Amount (minor units)
            <input
              required
              type="number"
              min={1}
              step={1}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <Button type="submit">Propose refund</Button>
        </fieldset>
      </form>
      <label className="field">
        Review ID
        <input
          value={id}
          maxLength={36}
          onChange={(event) => {
            setId(event.target.value);
            setResult(undefined);
          }}
        />
      </label>
      {['inspect', 'approve', 'execute', 'recover'].map((action) => (
        <Button
          key={action}
          type="button"
          disabled={busy || !id}
          onClick={() => {
            if (
              action === 'inspect' ||
              window.confirm('Confirm refund review action: ' + action + '?')
            )
              void run(action);
          }}
        >
          {action}
        </Button>
      ))}
      <FormError error={error} />
      {result && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
}
