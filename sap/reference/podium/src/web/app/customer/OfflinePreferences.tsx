import { useState, useRef } from 'react';
import { Button } from '@saplings/murphi-ui';
import { createMemoryOfflineStore, createOfflineQueue } from '@saplings/sdk/offline';
import { ConsoleError, message } from '../../api.js';
import type { customerApi, CustomerOverview } from '../../customer-api.js';

type Preference = CustomerOverview['preferences'];
type Pending = { id: string; payload: Preference };
type Queue = ReturnType<typeof createOfflineQueue<Preference>>;
type Health = Awaited<ReturnType<Queue['diagnostics']>>;

/** Session-only queue; no customer content or bearer token is persisted in browser storage. */
export function OfflinePreferences({
  api,
  preference,
  onSaved,
  onBusy,
  onPending,
  disabled,
  onUnauthorized,
}: {
  api: ReturnType<typeof customerApi>;
  preference: Preference;
  onSaved: () => Promise<void>;
  onBusy: (busy: boolean) => void;
  onPending: (pending: boolean) => void;
  disabled: boolean;
  onUnauthorized: () => void;
}) {
  const [state] = useState(() => {
    const store = createMemoryOfflineStore<Preference>(1);
    return {
      store,
      queue: createOfflineQueue(store, async (op) => {
        await api('/preferences', op.payload, op.id);
      }),
    };
  });
  const [draft, setDraft] = useState(preference.name),
    [pending, setPending] = useState<Pending>(),
    [health, setHealth] = useState<Health>(),
    [preview, setPreview] = useState<{
      current: Preference;
      proposed: Preference;
      operationId: string;
    }>(),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const running = useRef(false),
    revoked = useRef(false);
  function unauthorized() {
    revoked.current = true;
    onPending(false);
    onUnauthorized();
  }
  async function sync() {
    const rows = await state.store.list(),
      next = rows[0];
    setPending(next);
    onPending(Boolean(next));
    setHealth(await state.queue.diagnostics());
  }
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
      if (e instanceof ConsoleError && e.status === 401) unauthorized();
      else setError(message(e));
    } finally {
      try {
        if (!revoked.current) await sync();
      } finally {
        running.current = false;
        setBusy(false);
        onBusy(false);
      }
    }
  }
  async function replay() {
    setPreview(undefined);
    const result = await state.queue.flush();
    if (result.stopped === 'empty') {
      setNotice('Pending preference acknowledged.');
      await onSaved();
      return;
    }
    if (result.error instanceof ConsoleError && result.error.status === 401) {
      unauthorized();
      return;
    }
    if (result.error instanceof ConsoleError && result.error.status === 409) {
      const op = (await state.store.list())[0];
      const current = (await api<CustomerOverview>('/overview')).preferences;
      if (op) setPreview({ current, proposed: op.payload, operationId: op.id });
      setNotice('Conflict detected. Review the exact values before choosing a resolution.');
    } else setError('Replay stopped; the pending operation is retained. Retry when connected.');
  }
  return (
    <section aria-label="Offline sync health">
      <h3>Offline sync health</h3>
      <p>
        Session-only preference queue. Keep this page open until acknowledged. No automatic
        overwrite.
      </p>
      <label>
        Offline organization name{' '}
        <input
          value={draft}
          maxLength={100}
          disabled={disabled || busy || Boolean(pending)}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <Button
        type="button"
        disabled={disabled || busy || Boolean(pending) || !draft.trim()}
        onClick={() =>
          void run(async () => {
            await state.queue.enqueue({
              id: crypto.randomUUID(),
              payload: { name: draft.trim(), revision: preference.revision },
            });
            setNotice('Preference queued locally.');
          })
        }
      >
        Queue offline preference
      </Button>
      <Button
        type="button"
        disabled={disabled || busy || !pending || Boolean(preview)}
        onClick={() => void run(replay)}
      >
        Replay pending preference
      </Button>
      <dl>
        <dt>Pending operations</dt>
        <dd>{health?.pending ?? 0}</dd>
        <dt>Delivery attempts</dt>
        <dd>{health?.attempted ?? 0}</dd>
        <dt>Acknowledged</dt>
        <dd>{health?.acknowledged ?? 0}</dd>
        <dt>Failed attempts</dt>
        <dd>{health?.failures ?? 0}</dd>
        <dt>Conflicts</dt>
        <dd>{health?.conflicts ?? 0}</dd>
      </dl>
      {health && (
        <details>
          <summary>Ordered replay evidence</summary>
          <ol>
            {health.events.map((e, i) => (
              <li key={i}>
                Run {e.run} · operation {e.sequence} · {e.outcome}
              </li>
            ))}
          </ol>
        </details>
      )}
      {preview && (
        <section aria-label="Offline conflict preview">
          <h4>Review preference conflict</h4>
          <dl>
            <dt>Current server value (revision {preview.current.revision})</dt>
            <dd>{preview.current.name}</dd>
            <dt>Queued local value (revision {preview.proposed.revision})</dt>
            <dd>{preview.proposed.name}</dd>
          </dl>
          <Button
            type="button"
            disabled={disabled || busy}
            onClick={() => {
              if (window.confirm('Discard the queued change and keep the displayed server value?'))
                void run(async () => {
                  const op = (await state.store.list())[0];
                  if (op?.id !== preview.operationId)
                    throw Error('Queue changed; reload the conflict.');
                  await state.store.remove(op.id);
                  setPreview(undefined);
                  await onSaved();
                  setNotice('Server value retained.');
                });
            }}
          >
            Keep server value
          </Button>
          <Button
            type="button"
            disabled={disabled || busy}
            onClick={() => {
              if (
                window.confirm(
                  'Submit the displayed local value against the reviewed server revision?',
                )
              )
                void run(async () => {
                  const op = (await state.store.list())[0];
                  if (op?.id !== preview.operationId)
                    throw Error('Queue changed; reload the conflict.');
                  const current = (await api<CustomerOverview>('/overview')).preferences;
                  if (
                    current.revision !== preview.current.revision ||
                    current.name !== preview.current.name
                  ) {
                    setPreview({ ...preview, current });
                    throw Error('Server value changed. Review again.');
                  }
                  await state.store.remove(op.id);
                  await state.queue.enqueue({
                    id: crypto.randomUUID(),
                    payload: { name: preview.proposed.name, revision: current.revision },
                  });
                  await replay();
                });
            }}
          >
            Apply reviewed local value
          </Button>
        </section>
      )}
      {pending && !preview && (
        <Button
          type="button"
          disabled={disabled || busy}
          onClick={() => {
            if (
              window.confirm(
                'Discard this local operation? A previous lost response may have committed; refresh to reconcile.',
              )
            )
              void run(async () => {
                await state.store.remove(pending.id);
                await onSaved();
                setNotice('Local operation discarded.');
              });
          }}
        >
          Discard queued preference
        </Button>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
