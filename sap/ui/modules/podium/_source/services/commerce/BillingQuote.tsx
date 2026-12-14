import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function BillingQuote({
  request,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
}) {
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <h3>Fixed-period plan change quote</h3>
      <p>
        Uses stored plan prices and the SDK proration policy. This calculation never changes a
        subscription or issues a charge. Enter plan IDs from the live list above.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          setBusy(true);
          setResult(undefined);
          setError('');
          try {
            setResult(
              await request('/operations/billing-quote', {
                oldPlan: values.get('oldPlan'),
                newPlan: values.get('newPlan'),
                periodDays: Number(values.get('periodDays')),
                elapsedDays: Number(values.get('elapsedDays')),
                taxBps: Number(values.get('taxBps')),
              }),
            );
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Current plan ID
            <input name="oldPlan" required maxLength={200} />
          </label>
          <label className="field">
            Proposed plan ID
            <input name="newPlan" required maxLength={200} />
          </label>
          <label className="field">
            Billing period days
            <input name="periodDays" type="number" min="1" max="366" required defaultValue="30" />
          </label>
          <label className="field">
            Elapsed days
            <input name="elapsedDays" type="number" min="0" max="366" required defaultValue="15" />
          </label>
          <label className="field">
            Tax basis points
            <input name="taxBps" type="number" min="0" max="10000" required defaultValue="0" />
          </label>
          <Button type="submit">Calculate plan quote</Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {result !== undefined && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
}
