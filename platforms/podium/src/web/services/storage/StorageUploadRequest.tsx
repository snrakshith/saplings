import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';

type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
type Authorization = {
  requestId: string;
  url: string;
  expiresAt: number;
  headers?: Record<string, string>;
};

export function StorageUploadRequest({ request }: { request: Request }) {
  const [domain, setDomain] = useState('documents');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File>();
  const [authorization, setAuthorization] = useState<Authorization>();
  const [recoveryId, setRecoveryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const allowed = ['application/pdf', 'application/json', 'text/plain', 'image/png', 'image/jpeg'];
  const valid =
    !!file &&
    file.size > 0 &&
    file.size <= 10 * 1024 * 1024 &&
    allowed.includes(file.type) &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(name) &&
    name !== '.' &&
    name !== '..';

  async function requestUpload() {
    if (!file || !valid) return;
    setBusy(true);
    setError('');
    setStatus('');
    setAuthorization(undefined);
    const requestId = crypto.randomUUID();
    setRecoveryId(requestId);
    try {
      const result = await request<Authorization>('/operations/storage-governance', {
        action: 'upload-request',
        requestId,
        key: domain + '/' + name,
        bytes: file.size,
        contentType: file.type,
      });
      setAuthorization(result);
      setStatus('Upload authorized. Use the approved file and required headers before expiry.');
    } catch (e) {
      setError(message(e) + ' Recovery request ID: ' + requestId);
    } finally {
      setBusy(false);
    }
  }
  async function recover() {
    if (!recoveryId) return;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ status: string }>('/operations/storage-governance', {
        action: 'upload-recover',
        requestId: recoveryId,
      });
      setStatus(result.status);
      if (result.status === 'complete' || result.status === 'failed') {
        setAuthorization(undefined);
        setRecoveryId('');
      }
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Storage upload request">
      <h4>Request an authorized upload</h4>
      <label>
        Domain{' '}
        <select
          disabled={busy || !!recoveryId}
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
        >
          {['documents', 'reports', 'attachments', 'exports'].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </label>
      <label>
        Object name{' '}
        <input
          disabled={busy || !!recoveryId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={128}
        />
      </label>
      <label>
        File{' '}
        <input
          disabled={busy || !!recoveryId}
          type="file"
          accept={allowed.join(',')}
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      <p>
        Maximum 10 MiB. New keys only. File contents are not sent to the Console. Requested key:{' '}
        {domain}/{name || '…'}
      </p>
      <Button
        type="button"
        disabled={busy || !!recoveryId || !valid}
        onClick={() => void requestUpload()}
      >
        Request upload
      </Button>
      {authorization && (
        <div>
          <p>Expires: {new Date(authorization.expiresAt).toLocaleString()}</p>
          <p>Request ID: {authorization.requestId}</p>
          <label>
            Signed upload URL <input readOnly value={authorization.url} />
          </label>
          <p>
            Approved file: {file?.name} · {file?.size} bytes · {file?.type}. Transfer only the
            approved bytes using the signed URL; never send Console credentials to the provider.
          </p>
          <p>Required headers: {JSON.stringify(authorization.headers ?? {})}</p>
        </div>
      )}
      <label>
        Recovery request ID{' '}
        <input
          value={recoveryId}
          disabled={busy || !!authorization}
          onChange={(e) => setRecoveryId(e.target.value)}
          maxLength={128}
        />
      </label>
      <Button
        type="button"
        disabled={busy || !/^[A-Za-z0-9_-]{1,128}$/.test(recoveryId)}
        onClick={() => void recover()}
      >
        Check upload / recover reservation
      </Button>
      {recoveryId && !authorization && (
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                'Clear the local request ID only? This does not cancel a provider grant or release reserved quota. Record the ID before clearing.',
              )
            ) {
              setRecoveryId('');
              setError('');
              setStatus('Local request ID cleared; provider state unchanged.');
            }
          }}
        >
          Clear local request ID
        </Button>
      )}
      <FormError error={error} />
      {status && <p role="status">{status}</p>}
    </section>
  );
}
