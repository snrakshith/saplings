import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../api.js';
import { FormError } from '../forms/FormError.js';

export function EntitlementEditor({
  request,
  onSaved,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  onSaved: () => void;
}) {
  const [feature, setFeature] = useState('');
  const [expected, setExpected] = useState('absent');
  const [enabled, setEnabled] = useState('true');
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || !window.confirm('Update this explicit tenant entitlement?')) return;
        setBusy(true);
        setError('');
        try {
          await request('/operations/entitlements', {
            feature: feature.trim(),
            expected: expected === 'absent' ? null : expected === 'true',
            enabled: enabled === 'true',
            ...(expiry && { expiresAt: new Date(expiry).toISOString() }),
          });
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
          Expected current state
          <select value={expected} onChange={(event) => setExpected(event.target.value)}>
            <option value="absent">Absent</option>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </label>
        <label className="field">
          New state
          <select value={enabled} onChange={(event) => setEnabled(event.target.value)}>
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </label>
        <label className="field">Optional expiry (local time; after expiry the explicit grant is absent)
          <input type="datetime-local" value={expiry} onChange={event => setExpiry(event.target.value)} />
        </label>
        <Button type="submit">Save entitlement</Button>
      </fieldset>
      <FormError error={error} />
    </form>
  );
}
