import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Row = Record<string, unknown>;
type Mode = 'templates' | 'webhooks' | 'delivery';

export function NotificationManagement({
  request,
  mode,
  canWrite,
  canApprove = false,
}: {
  request: Request;
  mode: Mode;
  canWrite: boolean;
  canApprove?: boolean;
}) {
  const [id, setId] = useState('');
  const [revision, setRevision] = useState('0');
  const [channel, setChannel] = useState('email');
  const [reference, setReference] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [events, setEvents] = useState('');
  const [outcome, setOutcome] = useState('success');
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [next, setNext] = useState<string>();
  const [lastList, setLastList] = useState('');
  const [lastRoute, setLastRoute] = useState('');
  const [enabled, setEnabled] = useState(true);
  const path =
    mode === 'templates'
      ? 'notification-governance'
      : mode === 'webhooks'
        ? 'webhook-endpoints'
        : 'notification-delivery-fixtures';
  async function run(input: Row, route = path) {
    setBusy(true);
    setError('');
    setResult(undefined);
    setNext(undefined);
    try {
      const data = await request<Row>('/operations/' + route, input);
      setResult(data);
      if (typeof data.next === 'string') setNext(data.next);
      if (typeof input.action === 'string') setLastList(input.action);
      setLastRoute(route);
      if (typeof data.enabled === 'boolean') setEnabled(data.enabled);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  const rev = Number(revision);
  const valid = !!id.trim() && Number.isSafeInteger(rev) && rev >= 0;
  const eventList = events
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  return (
    <section>
      <h4>
        {mode === 'templates'
          ? 'Template versions, channels and my preferences'
          : mode === 'webhooks'
            ? 'Webhook endpoint registry'
            : 'Simulated delivery and dead letters'}
      </h4>
      <p>
        {mode === 'delivery'
          ? 'Development/test fixtures only. No real recipients or external delivery.'
          : 'Changes require scoped runtime authorization and approved host configuration.'}
      </p>
      <label className="field">
        Resource ID
        <input value={id} maxLength={200} onChange={(e) => setId(e.target.value)} disabled={busy} />
      </label>
      {mode !== 'delivery' && (
        <label className="field">
          Expected revision
          <input
            type="number"
            min="0"
            value={revision}
            onChange={(e) => setRevision(e.target.value)}
            disabled={busy}
          />
        </label>
      )}
      {mode === 'templates' && (
        <>
          <Button disabled={busy} onClick={() => void run({ action: 'versions' })}>
            List published versions
          </Button>
          <Button disabled={busy} onClick={() => void run({ action: 'channels' })}>
            List channels
          </Button>
          <Button
            disabled={busy || !canWrite || !valid}
            onClick={() => void run({ action: 'publish', id, revision: rev })}
          >
            Publish template revision
          </Button>
          <label className="field">
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value)} disabled={busy}>
              {['email', 'sms', 'push', 'inapp'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Approved host reference
            <input
              value={reference}
              maxLength={200}
              onChange={(e) => setReference(e.target.value)}
              disabled={busy}
            />
          </label>
          <Button
            disabled={busy || !canWrite || !valid || !reference}
            onClick={() =>
              void run({
                action: 'configure',
                id,
                revision: rev,
                channel,
                hostReference: reference,
              })
            }
          >
            Request channel activation
          </Button>
          <Button
            disabled={busy || !canApprove || !valid}
            onClick={() => {
              if (window.confirm('Approve this exact channel revision?'))
                void run({ action: 'approve', id, revision: rev });
            }}
          >
            Approve channel
          </Button>
          <h5>My notification preferences</h5>
          <Button
            disabled={busy}
            onClick={() => void run({ action: 'get', channel }, 'notification-preferences')}
          >
            Load preference
          </Button>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              disabled={busy}
              onChange={(e) => setEnabled(e.target.checked)}
            />{' '}
            Enabled
          </label>
          <Button
            disabled={busy}
            onClick={() =>
              void run({ action: 'set', channel, enabled }, 'notification-preferences')
            }
          >
            Save my preference
          </Button>
        </>
      )}
      {mode === 'webhooks' && (
        <>
          <Button disabled={busy} onClick={() => void run({ action: 'list' })}>
            List endpoints
          </Button>
          <label className="field">
            Approved HTTPS URL
            <input
              value={endpoint}
              maxLength={2048}
              onChange={(e) => setEndpoint(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="field">
            Host secret reference (not a secret)
            <input
              value={reference}
              maxLength={200}
              onChange={(e) => setReference(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="field">
            Registered events (comma separated)
            <input
              value={events}
              maxLength={4096}
              onChange={(e) => setEvents(e.target.value)}
              disabled={busy}
            />
          </label>
          <Button
            disabled={busy || !canWrite || !id || !endpoint || !reference || !eventList.length}
            onClick={() =>
              void run({
                action: 'register',
                id,
                endpoint,
                secretReference: reference,
                events: eventList,
              })
            }
          >
            Register endpoint
          </Button>
          <Button
            disabled={busy || !canWrite || !valid || !reference}
            onClick={() =>
              void run({ action: 'rotate', id, revision: rev, secretReference: reference })
            }
          >
            Rotate secret reference
          </Button>
          <Button
            disabled={busy || !canWrite || !valid || !eventList.length}
            onClick={() => void run({ action: 'subscribe', id, revision: rev, events: eventList })}
          >
            Update subscriptions
          </Button>
          <Button
            disabled={busy || !canWrite || !valid}
            onClick={() => {
              if (window.confirm('Disable this endpoint?'))
                void run({ action: 'disable', id, revision: rev });
            }}
          >
            Disable endpoint
          </Button>
        </>
      )}
      {mode === 'delivery' && (
        <>
          <Button
            disabled={busy || !id}
            onClick={() => void run({ action: 'detail', id }, 'notification-delivery-management')}
          >
            Runtime delivery details
          </Button>
          <Button
            disabled={busy}
            onClick={() => void run({ action: 'dead' }, 'notification-delivery-management')}
          >
            Runtime dead-letter queue
          </Button>
          <Button
            disabled={busy || !id || !canWrite}
            onClick={() => {
              if (window.confirm('Request an idempotent retry of this failed delivery?'))
                void run({ action: 'retry', id }, 'notification-delivery-management');
            }}
          >
            Request delivery retry
          </Button>
          <h5>Development fixtures</h5>
          <Button disabled={busy} onClick={() => void run({ action: 'list' })}>
            Delivery fixtures
          </Button>
          <Button disabled={busy} onClick={() => void run({ action: 'dead' })}>
            Dead letters
          </Button>
          <Button disabled={busy || !id} onClick={() => void run({ action: 'detail', id })}>
            Delivery detail
          </Button>
          <label className="field">
            Mock outcome
            <select value={outcome} onChange={(e) => setOutcome(e.target.value)} disabled={busy}>
              {['success', 'bounce', 'timeout'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <Button
            disabled={busy || !id}
            onClick={() => void run({ action: 'simulate', id, outcome })}
          >
            Simulate attempt / retry
          </Button>
        </>
      )}
      {next && (
        <Button
          disabled={busy}
          onClick={() => void run({ action: lastList, after: next }, lastRoute)}
        >
          Next page
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {result !== undefined && (
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </section>
  );
}
