import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';

export function CommerceCreate({
  kind,
  busy,
  submit,
}: {
  kind: 'plans' | 'coupons';
  busy: boolean;
  submit: (input: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [features, setFeatures] = useState('');
  const [maxUses, setMaxUses] = useState('1');
  const [customerLimit, setCustomerLimit] = useState('1');
  const [expiry, setExpiry] = useState('');
  const coupon = kind === 'coupons';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!window.confirm(coupon ? 'Create this coupon?' : 'Create this billing plan?')) return;
        submit(
          coupon
            ? {
                code: name.trim(),
                discountBps: Number(amount),
                maxUses: Number(maxUses),
                perCustomerLimit: Number(customerLimit),
                ...(expiry && { expiresAt: new Date(expiry).toISOString() }),
              }
            : {
                name: name.trim(),
                priceMinor: Number(amount),
                currency,
                features: features
                  .split(',')
                  .map((value) => value.trim())
                  .filter(Boolean),
              },
        );
      }}
    >
      <h4>{coupon ? 'Create coupon' : 'Create billing plan'}</h4>
      <label className="field">
        {coupon ? 'Coupon code' : 'Plan name'}
        <input
          required
          maxLength={coupon ? 80 : 200}
          value={name}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="field">
        {coupon ? 'Discount basis points (100 = 1%)' : 'Price in minor currency units'}
        <input
          required
          type="number"
          min={coupon ? 1 : 0}
          max={coupon ? 10000 : undefined}
          step={1}
          value={amount}
          disabled={busy}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      {coupon ? (
        <>
          <label className="field">
            Maximum uses
            <input
              required
              type="number"
              min={1}
              step={1}
              value={maxUses}
              disabled={busy}
              onChange={(event) => setMaxUses(event.target.value)}
            />
          </label>
          <label className="field">
            Per-customer limit
            <input
              required
              type="number"
              min={1}
              step={1}
              value={customerLimit}
              disabled={busy}
              onChange={(event) => setCustomerLimit(event.target.value)}
            />
          </label>
          <label className="field">
            Expiration (optional)
            <input
              type="datetime-local"
              value={expiry}
              disabled={busy}
              onChange={(event) => setExpiry(event.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <label className="field">
            ISO currency code
            <input
              required
              pattern="[A-Z]{3}"
              maxLength={3}
              value={currency}
              disabled={busy}
              onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            />
          </label>
          <label className="field">
            Feature keys (comma separated)
            <input
              value={features}
              maxLength={2000}
              disabled={busy}
              onChange={(event) => setFeatures(event.target.value)}
            />
          </label>
        </>
      )}
      <Button type="submit" disabled={busy || !name.trim() || !amount}>
        {coupon ? 'Create coupon' : 'Create plan'}
      </Button>
    </form>
  );
}
