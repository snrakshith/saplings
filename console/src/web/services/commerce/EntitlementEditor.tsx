import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function EntitlementEditor({
  request,
  onSaved,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  onSaved: () => void;
}) {
  const [feature, setFeature] = useState('');
  const [expected, setExpected] = useState('');
  const [enabled, setEnabled] = useState('true');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const revision = expected === '' ? null : Number(expected);
        if (revision !== null && (!/^\d+$/.test(expected) || !Number.isSafeInteger(revision))) {
          setError(
            'Enter the revision shown in the inventory, or leave blank for a new entitlement.',
          );
          return;
        }
        if (!window.confirm('Update this explicit tenant entitlement?')) return;
        setBusy(true);
        setError('');
        try {
          await request('/operations/entitlements', {
            feature: feature.trim(),
            expectedRevision: revision,
            enabled: enabled === 'true',
            ...(expiry && { expiresAt: new Date(expiry).toISOString() }),
          });
          setExpected('');
          onSaved();
        } catch (cause) {
          setError(message(cause));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Manage explicit feature entitlement</h3>
      <fieldset disabled={busy}>
        <label className="field">
          Feature key
          <input
            required
            maxLength={200}
            value={feature}
            onChange={(event) => setFeature(event.target.value)}
          />
        </label>
        <label className="field">
          Expected revision (blank for a new entitlement)
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={16}
            value={expected}
            onChange={(event) => setExpected(event.target.value)}
          />
        </label>
        <label className="field">
          New state
          <select value={enabled} onChange={(event) => setEnabled(event.target.value)}>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </label>
        <label className="field">
          Optional expiry (local time; after expiry the explicit grant is absent)
          <input
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
          />
        </label>
        <Button type="submit">Save entitlement</Button>
      </fieldset>
      <FormError error={error} />
    </form>
  );
}
