import { useState } from 'react';
import { Button, Card } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import type { Request } from '../configuration/RemoteConfig.js';

type Inspection = {
  found: boolean;
  total: number;
  firstSeen: number | null;
  lastSeen: number | null;
  events: { event: string; at: number; properties: Record<string, string> }[];
  next: number | null;
  truncated: boolean;
};
type Query = { subject: string; reason: string; from: number; to: number };
const date = (offset: number) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
export function SubjectExplorer({ request }: { request: Request }) {
  const [subject, setSubject] = useState('');
  const [reason, setReason] = useState('');
  const [from, setFrom] = useState(() => date(-6));
  const [through, setThrough] = useState(() => date(0));
  const [query, setQuery] = useState<Query>();
  const [result, setResult] = useState<Inspection>();
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(input: Query, page: number) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(
        await request<Inspection>('/miner', {
          action: 'workspace-inspect-subject',
          ...input,
          offset: page,
        }),
      );
      setQuery(input);
      setOffset(page);
    } catch (cause) {
      setError(message(cause));
      setQuery(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Subject inspection">
      <h2>Governed subject inspection</h2>
      <p>
        For authorized privacy/support operators only. Enter an exact known subject identifier and
        case reference. Each request is audited; at most seven days and 50 events per page are
        shown. Only approved public property values are projected. No people directory or raw
        payload export.
      </p>
      {error && <p role="alert">{error}</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            {
              subject: subject.trim(),
              reason: reason.trim(),
              from: Date.parse(from),
              to: Date.parse(through) + 86400000,
            },
            0,
          );
        }}
      >
        <fieldset disabled={busy}>
          <div className="fields">
            <label className="field">
              Exact subject ID
              <input
                required
                value={subject}
                maxLength={128}
                placeholder="u:known-id or a:known-id"
                onChange={(event) => {
                  setSubject(event.target.value);
                  setResult(undefined);
                }}
              />
            </label>
            <label className="field">
              Support/privacy case reference
              <input
                required
                value={reason}
                maxLength={80}
                placeholder="CASE-123"
                onChange={(event) => {
                  setReason(event.target.value);
                  setResult(undefined);
                }}
              />
            </label>
            <label className="field">
              Inspection start day
              <input
                type="date"
                required
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setResult(undefined);
                }}
              />
            </label>
            <label className="field">
              Inspection through day
              <input
                type="date"
                required
                value={through}
                onChange={(event) => {
                  setThrough(event.target.value);
                  setResult(undefined);
                }}
              />
            </label>
          </div>
          <Button type="submit">Inspect subject</Button>
        </fieldset>
      </form>
      {busy && <p role="status">Loading audited inspection…</p>}
      {result && (
        <Card variant="outlined">
          <h3>Observed activity</h3>
          <p>
            {result.found
              ? result.total + ' observed events in the selected range'
              : 'No matching retained activity'}
          </p>
          {result.firstSeen !== null && (
            <p>
              First observed: {new Date(result.firstSeen).toISOString()} · Last observed:{' '}
              {new Date(result.lastSeen!).toISOString()}
            </p>
          )}
          <div
            className="feature-table-scroll"
            role="region"
            aria-label="Subject event activity"
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">Time (UTC)</th>
                  <th scope="col">Event</th>
                  <th scope="col">Approved properties</th>
                </tr>
              </thead>
              <tbody>
                {result.events.map((row, index) => (
                  <tr key={index}>
                    <td>{new Date(row.at).toISOString()}</td>
                    <td>{row.event}</td>
                    <td>
                      {Object.entries(row.properties)
                        .map(([key, value]) => key + ': ' + value)
                        .join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.truncated && (
            <p>Only the first 5,000 matching events can be paged; narrow the range.</p>
          )}
          <div className="actions">
            <Button
              disabled={busy || !query || offset === 0}
              onClick={() => query && void run(query, Math.max(0, offset - 50))}
            >
              Previous events
            </Button>
            <Button
              disabled={busy || !query || result.next === null}
              onClick={() => query && result.next !== null && void run(query, result.next)}
            >
              Next events
            </Button>
          </div>
        </Card>
      )}
    </section>
  );
}
