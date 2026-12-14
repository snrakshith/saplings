import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
type Result = {
  id: string;
  events: { from: string; to: string; actor: string; at: string }[];
  truncated: boolean;
};
export function FindingHistory({
  request,
  rows,
}: {
  request: <T>(path: string, body?: unknown) => Promise<T>;
  rows: Record<string, unknown>[];
}) {
  const [id, setId] = useState(''),
    [history, setHistory] = useState<Result>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <section>
      <h4>Recent remediation transitions</h4>
      <label className="field">
        Finding
        <select
          disabled={busy}
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setHistory(undefined);
            setError('');
          }}
        >
          <option value="">Choose finding</option>
          {rows.map((row) => (
            <option key={String(row.id)} value={String(row.id)}>
              {String(row.title ?? row.id)}
            </option>
          ))}
        </select>
      </label>
      <Button
        disabled={busy || !id}
        onClick={async () => {
          setBusy(true);
          setHistory(undefined);
          setError('');
          try {
            setHistory(await request<Result>('/operations/security-finding-history', { id }));
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Load recent history
      </Button>
      {error && <p role="alert">{error}</p>}
      {history && (
        <>
          <p>
            {history.truncated
              ? 'Latest 50 recorded transitions; consult audit for earlier entries.'
              : 'Recorded transitions from this feature.'}
          </p>
          {!history.events.length ? (
            <p>No recorded transitions.</p>
          ) : (
            <table>
              <caption>Remediation state changes</caption>
              <thead>
                <tr>
                  <th>At</th>
                  <th>Actor</th>
                  <th>From</th>
                  <th>To</th>
                </tr>
              </thead>
              <tbody>
                {history.events.map((event, index) => (
                  <tr key={index}>
                    <td>{event.at}</td>
                    <td>{event.actor}</td>
                    <td>{event.from}</td>
                    <td>{event.to}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
