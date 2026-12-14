import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { consoleReadOperations, type ConsoleReadOperation } from '@saplings/catalog';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function RuntimeApiExplorer({
  request,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
}) {
  const [operation, setOperation] = useState<ConsoleReadOperation>('health');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <details className="panel">
      <summary>Runtime API explorer</summary>
      <p>
        Read-only requests to the selected tenant and environment. Both console and application
        authorization remain enforced. Arbitrary URLs and mutation methods are not accepted.
      </p>
      <label className="field">
        API operation
        <select
          value={operation}
          disabled={busy}
          onChange={(event) => {
            const selected = consoleReadOperations.find(([id]) => id === event.target.value);
            if (selected) setOperation(selected[0]);
            setResult('');
            setError('');
          }}
        >
          {consoleReadOperations.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>
        <code>GET /api/services/operations/{operation}</code>
      </p>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          setResult('');
          try {
            const response = await request<unknown>('/operations/' + operation);
            setResult(JSON.stringify(response, null, 2));
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        Execute authorized read
      </Button>
      <FormError error={error} />
      {result && <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{result}</pre>}
    </details>
  );
}
