import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export function InvoiceDetail({ request }: { request: Request }) {
  const [id, setId] = useState('');
  const [detail, setDetail] = useState<Record<string, unknown>>();
  const [reconciliation, setReconciliation] = useState<Record<string, unknown>>();
  const [busy, setBusy] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [error, setError] = useState('');
  async function inspect() {
    setBusy(true);
    setError('');
    setDetail(undefined);
    setReconciliation(undefined);
    try {
      const row = await request<Record<string, unknown>>('/operations/invoice-detail', { id });
      setDetail(row);
      setReconciliation(
        await request<Record<string, unknown>>('/operations/invoice-reconciliation', { id }),
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function providerCheck() {
    setBusy(true);
    setError('');
    setReconciliation(undefined);
    try {
      setReconciliation(
        await request<Record<string, unknown>>('/operations/invoice-provider-check', {
          id,
          orderId,
          paymentId,
        }),
      );
      setDetail(await request<Record<string, unknown>>('/operations/invoice-detail', { id }));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  function save() {
    if (!detail) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(detail, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'invoice-detail.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel">
      <h4>Invoice detail and capture evidence</h4>
      <p>
        Redacted JSON export. Reconciliation compares locally verified capture records, not a live
        provider balance.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) void inspect();
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Invoice ID
            <input
              required
              maxLength={200}
              value={id}
              onChange={(event) => {
                setId(event.target.value);
                setDetail(undefined);
                setReconciliation(undefined);
              }}
            />
          </label>
          <Button type="submit">View invoice</Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {detail && (
        <>
          <pre role="status" style={{ whiteSpace: 'pre-wrap' }}>
            {JSON.stringify(detail, null, 2)}
          </pre>
          <Button type="button" onClick={save}>
            Download redacted invoice
          </Button>
        </>
      )}
      {detail && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !busy &&
              window.confirm(
                'Verify this payment with the configured provider and reconcile the invoice?',
              )
            )
              void providerCheck();
          }}
        >
          <fieldset disabled={busy}>
            <label className="field">
              Provider order reference
              <input
                required
                maxLength={200}
                value={orderId}
                onChange={(event) => setOrderId(event.target.value)}
              />
            </label>
            <label className="field">
              Provider payment reference
              <input
                required
                maxLength={200}
                value={paymentId}
                onChange={(event) => setPaymentId(event.target.value)}
              />
            </label>
            <Button type="submit">Check live provider</Button>
          </fieldset>
        </form>
      )}
      {reconciliation && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap' }}>
          {JSON.stringify(reconciliation, null, 2)}
        </pre>
      )}
    </section>
  );
}
