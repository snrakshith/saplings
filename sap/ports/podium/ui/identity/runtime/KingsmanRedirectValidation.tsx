import { useState } from 'react';
import type { consoleApi } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { message } from '../../api.js';

export function KingsmanRedirectValidation({
  api,
  path,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
}) {
  const [input, setInput] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [result, setResult] = useState<string[] | null>(null);
  return (
    <section className="panel">
      <h2>Runtime redirect URI validation</h2>
      <p>
        Check exact callback URLs with the canonical Kingsman validator. This is a dry run; it does
        not register a client or change the runtime.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          setResult(null);
          try {
            const redirectUris = input
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean);
            if (!redirectUris.length) throw Error('Enter at least one callback URL.');
            const response = await api<{ valid: true; redirectUris: string[]; applied: false }>(
              path,
              'POST',
              { redirectUris },
            );
            setResult(response.redirectUris);
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          Callback URLs, one per line
          <textarea
            required
            maxLength={20000}
            rows={4}
            value={input}
            disabled={busy}
            onChange={(e) => {
              setInput(e.target.value);
              setResult(null);
              setError('');
            }}
          />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Validating…' : 'Validate redirect URIs'}
        </button>
        <FormError error={error} />
        {result && (
          <p role="status">{result.length} valid callback URL(s). No runtime changes applied.</p>
        )}
      </form>
    </section>
  );
}
