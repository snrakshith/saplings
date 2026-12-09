import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleAuditEvent } from '../../../contracts.js';
import { type consoleApi, download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function ConsoleAudit({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [events, setEvents] = useState<ConsoleAuditEvent[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [actor, setActor] = useState('');
  const [project, setProject] = useState('');
  const [extra, setExtra] = useState({
    tenant: '',
    environment: '',
    action: '',
    requestId: '',
    status: '',
  });
  const [applied, setApplied] = useState('');
  async function refresh(before?: number) {
    setBusy(true);
    setError('');
    setEvents(undefined);
    try {
      const params = new URLSearchParams(
        before === undefined
          ? {
              ...(actor.trim() && { actor: actor.trim() }),
              ...(project.trim() && { project: project.trim() }),
              ...Object.fromEntries(
                Object.entries(extra)
                  .filter(([, value]) => value.trim())
                  .map(([field, value]) => [field, value.trim()]),
              ),
            }
          : applied,
      );
      if (before === undefined) setApplied(params.toString());
      else params.set('before', String(before));
      setEvents(await api<ConsoleAuditEvent[]>('/console-audit?' + params.toString()));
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
        Up to 200 local request events per page. Intent and outcome share a request ID. No tokens or
        request bodies are stored. This local ledger is not an external tamper-proof audit service.
      </p>
      <div className="fields">
        <label className="field">
          Actor ID (exact)
          <input value={actor} maxLength={200} onChange={(event) => setActor(event.target.value)} />
        </label>
        <label className="field">
          Project ID (exact)
          <input
            value={project}
            maxLength={200}
            onChange={(event) => setProject(event.target.value)}
          />
        </label>
        {(['tenant', 'environment', 'action', 'requestId', 'status'] as const).map((field) => (
          <label className="field" key={field}>
            {
              {
                tenant: 'Tenant ID',
                environment: 'Environment',
                action: 'Action',
                requestId: 'Request correlation ID',
                status: 'Status (intent or HTTP code)',
              }[field]
            }
            <input
              maxLength={200}
              value={extra[field]}
              onChange={(event) =>
                setExtra((previous) => ({ ...previous, [field]: event.target.value }))
              }
            />
          </label>
        ))}
      </div>
      <Button type="button" disabled={busy} onClick={() => void refresh()}>
        Load audit events
      </Button>
      {events && (
        <>
          <Button type="button" onClick={() => download('console-audit-page.json', events)}>
            Export current audit page
          </Button>
          {events.length === 200 && (
            <Button type="button" disabled={busy} onClick={() => void refresh(events[199].id)}>
              Older audit events
            </Button>
          )}
        </>
      )}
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
