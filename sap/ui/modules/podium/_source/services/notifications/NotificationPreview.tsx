import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
type Request = <T>(endpoint: string, body?: unknown) => Promise<T>;
export function NotificationPreview({
  request,
  rows,
}: {
  request: Request;
  rows: Record<string, unknown>[];
}) {
  const [id, setId] = useState(''),
    [locale, setLocale] = useState('en'),
    [output, setOutput] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <section>
      <h4>Preview stored template</h4>
      <p>
        Uses canonical rendering with synthetic name, company, code, amount and date. No delivery or
        mutation.
      </p>
      <label className="field">
        Template
        <select
          disabled={busy}
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setOutput(undefined);
            setError('');
          }}
        >
          <option value="">Choose template</option>
          {rows
            .filter((r) => typeof r.id === 'string')
            .map((r) => (
              <option key={String(r.id)} value={String(r.id)}>
                {String(r.name ?? r.id)}
              </option>
            ))}
        </select>
      </label>
      <label className="field">
        Locale
        <input
          disabled={busy}
          maxLength={6}
          value={locale}
          onChange={(e) => {
            setLocale(e.target.value);
            setOutput(undefined);
          }}
        />
      </label>
      <Button
        disabled={busy || !id || !locale}
        onClick={async () => {
          setBusy(true);
          setError('');
          setOutput(undefined);
          try {
            const result = await request<{ body: string; fixture: boolean }>(
              '/operations/notification-preview',
              { id, locale },
            );
            if (result.fixture !== true || typeof result.body !== 'string')
              throw Error('Invalid preview');
            setOutput(result.body);
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Render fixture
      </Button>
      {error && <p role="alert">{error}</p>}
      {output !== undefined && (
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{output}</pre>
      )}
    </section>
  );
}
