import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';
type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export function BillingLifecycle({
  request,
  rows = [],
  onSaved,
  trends = false,
}: {
  request: Request;
  rows?: Record<string, unknown>[];
  onSaved?: () => void;
  trends?: boolean;
}) {
  const [months, setMonths] = useState('6'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [result, setResult] = useState<Record<string, unknown>>();
  async function run(endpoint: string, body: unknown) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(await request<Record<string, unknown>>(endpoint, body));
      if (!trends) onSaved?.();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h4>{trends ? 'Calendar usage trends' : 'Subscription lifecycle'}</h4>
      {trends ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void run('/operations/usage-trends', { months: Number(months) });
          }}
        >
          <label className="field">
            Months
            <input
              type="number"
              required
              min={1}
              max={12}
              value={months}
              onChange={(event) => setMonths(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            Load trends
          </Button>
        </form>
      ) : (
        <>
          <p>
            Cancellation is terminal. Resubscribe creates or returns a new pending or existing
            subscription; it does not restore the old one or charge a customer.
          </p>
          {rows
            .filter(
              (row) =>
                typeof row.id === 'string' &&
                ['pending', 'trialing', 'active', 'past_due', 'cancelled'].includes(
                  String(row.status),
                ),
            )
            .map((row) => {
              const cancelled = row.status === 'cancelled';
              return (
                <p key={String(row.id)}>
                  {String(row.id)} · {String(row.status)}{' '}
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          cancelled
                            ? 'Create a replacement subscription?'
                            : 'Cancel this subscription?',
                        )
                      )
                        void run('/operations/subscription-lifecycle', {
                          id: row.id,
                          expected: row.status,
                          action: cancelled ? 'resubscribe' : 'cancel',
                        });
                    }}
                  >
                    {cancelled ? 'Resubscribe' : 'Cancel'}
                  </Button>
                </p>
              );
            })}
        </>
      )}
      <FormError error={error} />
      {result && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
}
