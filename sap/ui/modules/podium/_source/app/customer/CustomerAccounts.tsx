import { useState, useRef } from 'react';
import { Button } from '@saplings/murphi-ui';
import { ConsoleError, message } from '../../api.js';
import type { customerApi } from '../../customer-api.js';
type Section = 'team' | 'billing' | 'tickets';
type Page = {
  items: { id: string; label: string; status: string; reference?: string }[];
  next: string | null;
};
type Ticket = {
  id: string;
  subject: string;
  status: string;
  comments: { id: string; body: string; createdAt: string; author: string }[];
  next: string | null;
};
export function CustomerAccounts({
  api,
  disabled,
  onBusy,
  onUnauthorized,
  onRequest,
}: {
  api: ReturnType<typeof customerApi>;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onUnauthorized: () => void;
  onRequest: () => Promise<void>;
}) {
  const [section, setSection] = useState<Section>('team'),
    [page, setPage] = useState<Page>(),
    [ticket, setTicket] = useState<Ticket>(),
    [body, setBody] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const running = useRef(false);
  async function run(fn: () => Promise<void>) {
    if (running.current || disabled) return;
    running.current = true;
    setBusy(true);
    onBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      if (e instanceof ConsoleError && e.status === 401) onUnauthorized();
      else setError(message(e));
    } finally {
      running.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  async function load(next: Section, after?: string) {
    setPage(undefined);
    setTicket(undefined);
    setBody('');
    setPage(await api<Page>('/' + next + (after ? '?after=' + encodeURIComponent(after) : '')));
  }
  async function detail(id: string, after?: string) {
    setTicket(undefined);
    setTicket(
      await api<Ticket>(
        '/ticket?id=' +
          encodeURIComponent(id) +
          (after ? '&after=' + encodeURIComponent(after) : ''),
      ),
    );
  }
  return (
    <section aria-label="Customer application account">
      <h2>Team, billing and application support</h2>
      <p>
        Application records are available only through a host-configured customer account provider.
        Review requests do not change billing or membership directly.
      </p>
      {(['team', 'billing', 'tickets'] as const).map((value) => (
        <Button
          key={value}
          type="button"
          disabled={disabled || busy}
          onClick={() =>
            void run(async () => {
              setSection(value);
              await load(value);
            })
          }
        >
          {value === 'team'
            ? 'View team'
            : value === 'billing'
              ? 'View billing'
              : 'View application tickets'}
        </Button>
      ))}
      {page && (
        <>
          <h3>
            {section === 'team'
              ? 'Team members'
              : section === 'billing'
                ? 'Subscriptions'
                : 'Application support tickets'}
          </h3>
          {page.items.length === 0 && <p>No records in this page.</p>}
          <ul>
            {page.items.map((row) => (
              <li key={row.id}>
                {row.label} — {row.status}
                {row.reference ? ' · ' + row.reference : ''}
                {section === 'tickets' ? (
                  <Button
                    type="button"
                    disabled={disabled || busy}
                    onClick={() => void run(() => detail(row.id))}
                  >
                    View ticket status
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={disabled || busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Submit a review request for this exact record? No account change is applied.',
                        )
                      )
                        void run(async () => {
                          await api('/' + section + '/review', { id: row.id });
                          setNotice('Account review requested.');
                          await onRequest();
                        });
                    }}
                  >
                    Request {section === 'team' ? 'membership' : 'billing'} review
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {page.next && (
            <Button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run(() => load(section, page.next!))}
            >
              More account records
            </Button>
          )}
        </>
      )}
      {ticket && (
        <section aria-label="Customer-visible ticket status">
          <h3>{ticket.subject}</h3>
          <p>Status: {ticket.status}</p>
          <ul>
            {ticket.comments.map((c) => (
              <li key={c.id}>
                {c.author} · {c.createdAt}: {c.body}
              </li>
            ))}
          </ul>
          {ticket.next && (
            <Button
              type="button"
              disabled={disabled || busy}
              onClick={() => void run(() => detail(ticket.id, ticket.next!))}
            >
              More ticket comments
            </Button>
          )}
          {!['resolved', 'closed'].includes(ticket.status) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await api('/ticket/comment', { id: ticket.id, body: body.trim() });
                  setBody('');
                  await detail(ticket.id);
                  setNotice('Ticket comment sent.');
                });
              }}
            >
              <label>
                Ticket comment{' '}
                <textarea
                  required
                  maxLength={2000}
                  value={body}
                  disabled={disabled || busy}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={disabled || busy || !body.trim()}>
                Send ticket comment
              </Button>
            </form>
          )}
        </section>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
