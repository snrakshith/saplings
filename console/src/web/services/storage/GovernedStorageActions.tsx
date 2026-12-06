import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export type StorageActions = {
  download: boolean;
  metadata: boolean;
  usage: boolean;
  propose: boolean;
  approve: boolean;
  execute: boolean;
};
export function GovernedStorageActions({
  request,
  capabilities,
}: {
  request: Request;
  capabilities: StorageActions;
}) {
  const [key, setKey] = useState(''),
    [version, setVersion] = useState(''),
    [revision, setRevision] = useState('1'),
    [title, setTitle] = useState('');
  const [review, setReview] = useState<{
    id: string;
    key: string;
    version: string;
    reason: string;
    requestedBy: string;
    expiresAt: number;
    status: string;
    reviewDigest: string;
  }>();
  const [reason, setReason] = useState(''),
    [operation, setOperation] = useState(''),
    [domain, setDomain] = useState('all');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [link, setLink] = useState<{
      url: string;
      expiresAt: number;
      headers?: Record<string, string>;
    }>(),
    [usage, setUsage] = useState<{
      bytes: number;
      count: number;
      reservedBytes: number;
      reservedCount: number;
      limit: { bytes: number; count: number };
    }>();
  const targetValid =
    /^(documents|reports|attachments|exports)\/[A-Za-z0-9][A-Za-z0-9._/-]{0,500}$/.test(key) &&
    !key.split('/').some((p) => !p || p === '.' || p === '..') &&
    version.trim().length > 0 &&
    version.length <= 512;
  const operationValid = /^[a-zA-Z0-9_-]{1,128}$/.test(operation);
  const revisionValid =
    /^[1-9][0-9]{0,15}$/.test(revision) && Number.isSafeInteger(Number(revision));
  const call = <T,>(body: unknown) => request<T>('/operations/storage-governance', body);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    setLink(undefined);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function decision(action: 'delete-approve' | 'delete-execute' | 'delete-reconcile') {
    if (
      action === 'delete-approve' &&
      (!review ||
        review.id !== operation ||
        review.status !== 'pending' ||
        review.expiresAt <= Date.now())
    )
      return;
    if (
      action !== 'delete-reconcile' &&
      !window.confirm('Confirm ' + action + ' for the exact request ID ' + operation + '?')
    )
      return;
    void run(async () => {
      const result = await call<{ status: string }>({
        action,
        requestId: operation,
        ...(action === 'delete-approve' && { reviewDigest: review!.reviewDigest }),
      });
      setReview(undefined);
      setNotice(result.status);
    });
  }
  return (
    <section aria-label="Governed storage actions">
      <h4>Governed storage actions</h4>
      <p>
        Only objects enrolled in the governed ledger are eligible. Provider links are short-lived
        credentials; do not share them.
      </p>
      <fieldset disabled={busy}>
        <legend>Exact object identity</legend>
        <label>
          Governed object key{' '}
          <input
            value={key}
            maxLength={512}
            onChange={(e) => {
              setKey(e.target.value);
              setLink(undefined);
            }}
          />
        </label>
        <label>
          Object version{' '}
          <input
            value={version}
            maxLength={512}
            onChange={(e) => {
              setVersion(e.target.value);
              setLink(undefined);
            }}
          />
        </label>
        {capabilities.download && (
          <Button
            type="button"
            disabled={!targetValid}
            onClick={() =>
              void run(async () => {
                const result = await call<NonNullable<typeof link>>({
                  action: 'download',
                  key,
                  version,
                });
                setLink(result);
              })
            }
          >
            Request versioned download
          </Button>
        )}
        {capabilities.metadata && (
          <>
            <label>
              Metadata revision{' '}
              <input value={revision} onChange={(e) => setRevision(e.target.value)} />
            </label>
            <label>
              Replacement metadata title{' '}
              <input value={title} maxLength={256} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <p>Replaces the governed metadata record; does not modify provider object content.</p>
            <Button
              type="button"
              disabled={!targetValid || !revisionValid}
              onClick={() => {
                if (window.confirm('Replace metadata for this exact object version?'))
                  void run(async () => {
                    const result = await call<{ revision: number }>({
                      action: 'metadata',
                      key,
                      version,
                      revision: Number(revision),
                      metadata: { title },
                    });
                    setRevision(String(result.revision));
                    setNotice('Metadata saved at revision ' + result.revision);
                  });
              }}
            >
              Save metadata
            </Button>
          </>
        )}
        {capabilities.propose && (
          <>
            <label>
              Deletion reason{' '}
              <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
            <Button
              type="button"
              disabled={!targetValid || !reason.trim()}
              onClick={() =>
                void run(async () => {
                  const row = await call<{ id: string; status: string }>({
                    action: 'delete-propose',
                    key,
                    version,
                    reason,
                  });
                  setOperation(row.id);
                  setReview(undefined);
                  setNotice('Deletion proposed: ' + row.status);
                })
              }
            >
              Propose deletion
            </Button>
          </>
        )}
      </fieldset>
      {link && (
        <>
          <label>
            Signed download URL <input readOnly value={link.url} />
          </label>
          <p>
            Expires {new Date(link.expiresAt).toLocaleString()} · Required headers:{' '}
            {JSON.stringify(link.headers ?? {})}
          </p>
        </>
      )}
      {(capabilities.approve || capabilities.execute) && (
        <fieldset disabled={busy}>
          <legend>Independent deletion workflow</legend>
          <label>
            Deletion request ID{' '}
            <input
              value={operation}
              maxLength={128}
              onChange={(e) => {
                setOperation(e.target.value);
                setReview(undefined);
              }}
            />
          </label>
          {capabilities.approve && (
            <>
              <Button
                type="button"
                disabled={!operationValid}
                onClick={() =>
                  void run(async () => {
                    setReview(undefined);
                    setReview(
                      await call<NonNullable<typeof review>>({
                        action: 'delete-review',
                        requestId: operation,
                      }),
                    );
                  })
                }
              >
                Review exact deletion proposal
              </Button>
              {review && (
                <div>
                  <p>
                    Key: {review.key} · Version: {review.version}
                  </p>
                  <p>
                    Reason: {review.reason} · Requested by: {review.requestedBy}
                  </p>
                  <p>
                    Status: {review.status} · Expires: {new Date(review.expiresAt).toLocaleString()}
                  </p>
                </div>
              )}
              <Button
                type="button"
                disabled={
                  !operationValid ||
                  review?.id !== operation ||
                  review.status !== 'pending' ||
                  review.expiresAt <= Date.now()
                }
                onClick={() => decision('delete-approve')}
              >
                Approve reviewed deletion
              </Button>
            </>
          )}
          {capabilities.execute && (
            <>
              <Button
                type="button"
                disabled={!operationValid}
                onClick={() => decision('delete-execute')}
              >
                Execute approved deletion
              </Button>
              <Button
                type="button"
                disabled={!operationValid}
                onClick={() => decision('delete-reconcile')}
              >
                Reconcile deletion
              </Button>
            </>
          )}
        </fieldset>
      )}
      {capabilities.usage && (
        <fieldset disabled={busy}>
          <legend>Governed usage ledger</legend>
          <label>
            Ledger domain{' '}
            <select
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value);
                setUsage(undefined);
              }}
            >
              {['all', 'documents', 'reports', 'attachments', 'exports'].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                setUsage(undefined);
                setUsage(await call<NonNullable<typeof usage>>({ action: 'usage', domain }));
              })
            }
          >
            Read governed usage
          </Button>
          {usage && (
            <p>
              Committed: {usage.bytes} bytes / {usage.count} objects. Reserved:{' '}
              {usage.reservedBytes} bytes / {usage.reservedCount} objects. Limit:{' '}
              {usage.limit.bytes} bytes / {usage.limit.count} objects.
            </p>
          )}
        </fieldset>
      )}
      <FormError error={error} />
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
