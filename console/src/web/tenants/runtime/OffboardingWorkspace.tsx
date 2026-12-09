import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { type consoleApi, message } from '../../api.js';
type RecordView = {
  status: string;
  step: number;
  requestedBy: string | null;
  approvedBy: string | null;
  evidenceCount: number;
};
type Status = { configured: boolean; mode: 'mock' | 'live' | null; record: RecordView | null };
const stages = [
  'Freeze access',
  'Revoke credentials',
  'Export',
  'Purge external',
  'Purge records',
  'Verify',
];
export function OffboardingWorkspace({
  api,
  path,
  operator,
  tenantId,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  operator: ConsoleSession;
  tenantId: string;
}) {
  const [state, setState] = useState<Status>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(''),
    [confirm, setConfirm] = useState('');
  useEffect(() => {
    let active = true;
    void api<Status>(path).then(
      (v) => {
        if (active) setState(v);
      },
      (e) => {
        if (active) setError(message(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, path]);
  const execute = async (body?: unknown) => {
    setBusy(true);
    setError('');
    try {
      if (body) await api(path, 'POST', body);
      setState(await api<Status>(path));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const record = state?.record,
    canWrite = ['admin', 'operator'].includes(operator.role);
  return (
    <section className="panel" aria-label="Tenant offboarding">
      <h2>Tenant offboarding</h2>
      <p>
        Existing SDK workflow. Offboarding freezes logical access; physical deletion requires
        trusted configured handlers. Legal holds block destructive work.
      </p>
      <Button type="button" disabled={busy} onClick={() => void execute()}>
        Refresh offboarding
      </Button>
      {error && <p role="alert">{error}</p>}
      {!state ? (
        <p role="status">Offboarding status unavailable until loaded.</p>
      ) : !state.configured ? (
        <p>No offboarding provider configured.</p>
      ) : (
        <>
          <p>
            {state.mode === 'mock'
              ? 'Mock offboarding — no physical data or resources deleted.'
              : 'Host-configured offboarding'}
          </p>
          {!record ? (
            <>
              <p>No offboarding request.</p>
              {canWrite && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void execute({ action: 'request', confirm, reason });
                  }}
                >
                  <label>
                    Reason
                    <textarea
                      required
                      maxLength={500}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <label>
                    Type tenant key to confirm
                    <input required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  </label>
                  <Button type="submit" disabled={busy || confirm !== tenantId || !reason.trim()}>
                    Request offboarding
                  </Button>
                </form>
              )}
            </>
          ) : (
            <>
              <p role="status">
                Status: {record.status} · evidence receipts: {record.evidenceCount}
              </p>
              <ol>
                {stages.map((s, i) => (
                  <li key={s}>
                    {s}: {i < record.step ? 'complete' : i === record.step ? 'next' : 'pending'}
                  </li>
                ))}
              </ol>
              <p>
                Requested by {record.requestedBy ?? 'Unknown'} · Approved by{' '}
                {record.approvedBy ?? 'Not approved'}
              </p>
              {canWrite && record.status === 'requested' && record.requestedBy !== operator.id && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Approve this exact tenant offboarding request?'))
                      void execute({ action: 'approve' });
                  }}
                >
                  Approve independently
                </Button>
              )}
              {canWrite && ['approved', 'running'].includes(record.status) && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Advance the approved offboarding workflow one step?'))
                      void execute({ action: 'advance' });
                  }}
                >
                  Advance offboarding step
                </Button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
