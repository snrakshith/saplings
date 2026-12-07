import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
type Detail = {
  id: string;
  subject: string;
  status: string;
  comments: { id: string; body: string; createdAt: string; author: string }[];
  next: string | null;
  sla?: { dueAt: string; overdue: boolean; remainingMs: number; escalatedAt?: string };
  canComment?: boolean;
  canEscalate?: boolean;
};
export function SupportTicketDetails({
  rows,
  request,
}: {
  rows: Record<string, unknown>[];
  request: <T>(path: string, body?: unknown) => Promise<T>;
}) {
  const [id, setId] = useState(''),
    [internal, setInternal] = useState(false),
    [detail, setDetail] = useState<Detail>();
  const [body, setBody] = useState(''),
    [key, setKey] = useState(() => crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  async function load(ticket = id, notes = internal, after?: string) {
    setDetail(undefined);
    const query = new URLSearchParams({
      ticket,
      ...(notes && { internal: '1' }),
      ...(after && { before: after }),
    });
    setDetail(await request<Detail>('/operations/support-ticket-detail?' + query));
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Support ticket conversation">
      <h3>Ticket conversation and SLA</h3>
      <label>
        Support ticket{' '}
        <select
          value={id}
          disabled={busy}
          onChange={(e) => {
            setId(e.target.value);
            setDetail(undefined);
            setBody('');
            setKey(crypto.randomUUID());
          }}
        >
          <option value="">Select a ticket</option>
          {rows
            .filter((r) => typeof r.id === 'string')
            .map((r) => (
              <option key={String(r.id)} value={String(r.id)}>
                {String(r.subject ?? r.id)}
              </option>
            ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={internal}
          disabled={busy}
          onChange={(e) => {
            setInternal(e.target.checked);
            setDetail(undefined);
            setBody('');
            setKey(crypto.randomUUID());
          }}
        />{' '}
        Internal notes (support only)
      </label>
      <Button disabled={busy || !id} type="button" onClick={() => void run(() => load())}>
        Load ticket conversation
      </Button>
      {detail && (
        <>
          <p>
            {detail.subject} · {detail.status}
          </p>
          {detail.sla ? (
            <p>
              SLA due {detail.sla.dueAt} · {detail.sla.overdue ? 'Overdue' : 'Not overdue'}{' '}
              {detail.sla.escalatedAt ? '· Escalated' : ''}
            </p>
          ) : (
            <p>SLA policy unavailable</p>
          )}
          <ul>
            {detail.comments.map((c) => (
              <li key={c.id}>
                {c.author} · {c.createdAt}: {c.body}
              </li>
            ))}
          </ul>
          {detail.next && (
            <Button
              disabled={busy}
              type="button"
              onClick={() => void run(() => load(id, internal, detail.next!))}
            >
              More comments
            </Button>
          )}
          {detail.canComment && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await request('/operations/support-tickets', {
                    action: 'comment',
                    id,
                    body: body.trim(),
                    internal,
                    key,
                  });
                  setBody('');
                  setKey(crypto.randomUUID());
                  setNotice('Comment saved.');
                  await load();
                });
              }}
            >
              <label>
                {internal ? 'Internal note' : 'Customer-visible comment'}{' '}
                <textarea
                  value={body}
                  disabled={busy}
                  maxLength={2000}
                  required
                  onChange={(e) => {
                    setBody(e.target.value);
                    setKey(crypto.randomUUID());
                  }}
                />
              </label>
              <Button type="submit" disabled={busy || !body.trim()}>
                Add comment
              </Button>
            </form>
          )}
          {detail.canEscalate && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Queue the registered SLA escalation?'))
                  void run(async () => {
                    await request('/operations/support-tickets', { action: 'escalate', id });
                    setNotice('Escalation queued. Refresh to inspect the result.');
                    await load();
                  });
              }}
            >
              Escalate overdue ticket
            </Button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
