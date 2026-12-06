import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function LiveAI({
  request,
  models,
}: {
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  models: string[];
}) {
  const [model, setModel] = useState(models[0] ?? '');
  const [prompt, setPrompt] = useState('');
  const [limit, setLimit] = useState('128');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState('');
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          busy ||
          !window.confirm('Send this prompt to the configured live AI provider? Charges may apply.')
        )
          return;
        setBusy(true);
        setError('');
        setResult(undefined);
        try {
          setResult(
            await request('/operations/ai', {
              model,
              prompt,
              maxOutputTokens: Number(limit),
              key: crypto.randomUUID(),
            }),
          );
        } catch (error) {
          setError(message(error));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>
        Live provider call. Do not submit secrets or sensitive data. Refresh to see current budget.
        Failed or ambiguous calls may retain budget; do not automatically retry.
      </p>
      <fieldset disabled={busy}>
        <label className="field">
          Allowed model
          <select value={model} onChange={(event) => setModel(event.target.value)}>
            {models.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Prompt
          <textarea
            required
            maxLength={4096}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <label className="field">
          Output token limit
          <input
            required
            type="number"
            min="1"
            max="1024"
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={!model}>
          Generate with live provider
        </Button>
      </fieldset>
      <FormError error={error} />
      {result !== undefined && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </form>
  );
}
