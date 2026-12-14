import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { customerApi } from '../../customer-api.js';

type Row = Record<string, unknown>;
type Page = { items: Row[]; nextCursor?: string };
const views = [
  'members',
  'membership-effects',
  'subscriptions',
  'invoices',
  'integrations',
] as const;
export function CustomerRuntimePanel({
  api,
  busy,
  run,
}: {
  api: ReturnType<typeof customerApi>;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
}) {
  const [view, setView] = useState<(typeof views)[number]>('members');
  const [page, setPage] = useState<Page>();
  const [email, setEmail] = useState('');
  const [effect, setEffect] = useState<{ id: string; kind: string; status: string }>();
  const [plan, setPlan] = useState('');
  const [quote, setQuote] = useState<Row>();
  const [notice, setNotice] = useState('');
  async function load(next = view, cursor?: string) {
    setPage(
      await api<Page>('/runtime/' + next + (cursor ? '?after=' + encodeURIComponent(cursor) : '')),
    );
  }
  return (
    <section>
      <h2>Customer application management</h2>
      <p>Access depends on the verified application identity and its current permissions.</p>
      {views.map((v) => (
        <Button
          key={v}
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setView(v);
              setPage(undefined);
              setQuote(undefined);
              setEffect(undefined);
              setNotice('');
              await load(v);
            })
          }
        >
          {v}
        </Button>
      ))}
      {page && (
        <>
          {view === 'members' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const result = await api<{ id: string; kind: string; status: string }>(
                    '/runtime/invite',
                    { email, role: 'member' },
                  );
                  setEffect(result);
                  setNotice(
                    result.status === 'completed'
                      ? 'Invitation accepted by delivery provider.'
                      : result.status === 'expired'
                        ? 'Invitation expired. Create a new invitation.'
                        : 'Invitation recorded. Delivery pending; retry safely.',
                  );
                  setEmail('');
                });
              }}
            >
              <label className="field">
                Invite member email
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy}>
                Create invitation
              </Button>
            </form>
          )}
          {view === 'subscriptions' && (
            <label className="field">
              Target plan ID
              <input
                maxLength={200}
                value={plan}
                onChange={(e) => {
                  setPlan(e.target.value);
                  setQuote(undefined);
                }}
              />
            </label>
          )}
          {page.items.length === 0 && <p>No visible records on this page.</p>}
          {page.items.map((row) => (
            <section key={String(row.id)}>
              <dl>
                {Object.entries(row).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {v === null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)}
                    </dd>
                  </div>
                ))}
              </dl>
              {view === 'members' && row.status === 'active' && row.role === 'member' && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Revoke this membership?'))
                      void run(async () => {
                        const result = await api<{
                          effect: { id: string; kind: string; status: string };
                        }>('/runtime/revoke', { id: row.id, revision: row.revision ?? 0 });
                        setEffect(result.effect);
                        setNotice(
                          result.effect.status === 'completed'
                            ? 'Membership revoked and provider acknowledged.'
                            : 'Membership revoked locally; external revocation pending.',
                        );
                        await load();
                      });
                  }}
                >
                  Revoke membership
                </Button>
              )}
              {view === 'membership-effects' && row.status === 'pending' && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{ id: string; kind: string; status: string }>(
                        '/runtime/membership-effect-retry',
                        { id: row.id },
                      );
                      setNotice('Membership operation: ' + result.status);
                      await load();
                    })
                  }
                >
                  Retry operation
                </Button>
              )}
              {view === 'subscriptions' && row.status === 'active' && (
                <Button
                  type="button"
                  disabled={busy || !plan.trim()}
                  onClick={() =>
                    void run(async () =>
                      setQuote(
                        await api<Row>('/runtime/quote', {
                          subscriptionId: row.id,
                          planId: plan.trim(),
                        }),
                      ),
                    )
                  }
                >
                  Request quote
                </Button>
              )}
              {view === 'invoices' && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{ filename: string; base64: string }>(
                        '/runtime/invoice-download',
                        { id: row.id },
                      );
                      const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
                      const url = URL.createObjectURL(
                        new Blob([bytes], { type: 'application/octet-stream' }),
                      );
                      const link = document.createElement('a');
                      link.href = url;
                      link.download = result.filename;
                      link.click();
                      URL.revokeObjectURL(url);
                    })
                  }
                >
                  Download invoice
                </Button>
              )}
              {view === 'integrations' && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api('/runtime/integration-update', {
                        id: row.id,
                        revision: row.revision ?? 0,
                        enabled: row.enabled !== true,
                      });
                      await load();
                    })
                  }
                >
                  {row.enabled === true ? 'Disable' : 'Enable'}
                </Button>
              )}
            </section>
          ))}
          {quote && view === 'subscriptions' && (
            <section>
              <h3>Plan change quote</h3>
              <pre>{JSON.stringify(quote, null, 2)}</pre>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api('/runtime/subscription-change', {
                      subscriptionId: quote.subscriptionId,
                      planId: quote.planId,
                      effectiveAt: quote.effectiveAt,
                      fingerprint: quote.fingerprint,
                    });
                    setQuote(undefined);
                    setNotice(
                      'Change request submitted for review. No billing change or charge has been applied.',
                    );
                  })
                }
              >
                Submit change request
              </Button>
            </section>
          )}
          {page.nextCursor && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void run(() => load(view, page.nextCursor))}
            >
              Next page
            </Button>
          )}
        </>
      )}
      {effect?.status === 'pending' && (
        <Button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const result = await api<{ id: string; kind: string; status: string }>(
                '/runtime/membership-effect-retry',
                { id: effect.id },
              );
              setEffect(result);
              setNotice('Membership operation: ' + result.status);
            })
          }
        >
          Retry pending {effect.kind === 'invite' ? 'delivery' : 'revocation'}
        </Button>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
