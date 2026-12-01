import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleAuditEvent } from '../../contracts.js';
import { type consoleApi, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

export function ConsoleAudit({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [events, setEvents] = useState<ConsoleAuditEvent[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setEvents(await api<ConsoleAuditEvent[]>('/console-audit'));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Console audit</h2>
      <p>
        Latest 200 local request events. Intent and outcome share a request ID. No tokens or request
        bodies are stored. This local ledger is not an external tamper-proof audit service.
      </p>
      <Button type="button" disabled={busy} onClick={() => void refresh()}>
        Load audit events
      </Button>
      <FormError error={error} />
      {events && (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                {[
                  'Time',
                  'Actor',
                  'Action',
                  'Project',
                  'Tenant',
                  'Environment',
                  'Status',
                  'Request',
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{event.at}</td>
                  <td>{event.actor}</td>
                  <td>
                    {event.method} {event.action}
                  </td>
                  <td>{event.project ?? '—'}</td>
                  <td>{event.tenant ?? '—'}</td>
                  <td>{event.environment ?? '—'}</td>
                  <td>{event.status ?? 'Intent'}</td>
                  <td>{event.requestId}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!events.length && <p>No recorded events.</p>}
        </div>
      )}
    </section>
  );
}
