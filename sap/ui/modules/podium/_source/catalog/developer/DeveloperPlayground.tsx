import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { searchFixture, simulateGeneration } from '../developer-playground.js';

export function DeveloperPlayground() {
  const [kind, setKind] = useState('ai');
  const [prompt, setPrompt] = useState('Summarize a sample project');
  const [budget, setBudget] = useState('100');
  const [outputTokens, setOutputTokens] = useState('20');
  const [query, setQuery] = useState('report');
  const [restricted, setRestricted] = useState(false);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <details className="panel">
      <summary>SDK developer playgrounds</summary>
      <p>
        Executes the real Saplings generation orchestration or tenant-aware memory search against
        fixed synthetic fixtures. No network calls, provider credentials, live data or charges.
      </p>
      <label className="field">
        Playground
        <select
          aria-label="Playground"
          value={kind}
          disabled={busy}
          onChange={(event) => {
            setKind(event.target.value);
            setOutput('');
            setError('');
          }}
        >
          <option value="ai">AI budget and generation fixture</option>
          <option value="search">Search authorization fixture</option>
        </select>
      </label>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setOutput('');
          setError('');
          try {
            const result =
              kind === 'ai'
                ? await simulateGeneration(prompt, Number(budget), Number(outputTokens))
                : await searchFixture(query, restricted);
            setOutput(JSON.stringify(result, null, 2));
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          {kind === 'ai' ? (
            <>
              <label className="field">
                Synthetic prompt
                <textarea
                  value={prompt}
                  maxLength={4096}
                  onChange={(event) => setPrompt(event.target.value)}
                />
              </label>
              <label className="field">
                Token budget
                <input
                  type="number"
                  required
                  min="1"
                  max="100000"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                />
              </label>
              <label className="field">
                Maximum output tokens
                <input
                  type="number"
                  required
                  min="1"
                  max="1024"
                  value={outputTokens}
                  onChange={(event) => setOutputTokens(event.target.value)}
                />
              </label>
              <p>The example rate card is synthetic, not current provider pricing.</p>
            </>
          ) : (
            <>
              <label className="field">
                Fixture search query
                <input
                  value={query}
                  maxLength={500}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={restricted}
                  onChange={(event) => setRestricted(event.target.checked)}
                />{' '}
                Simulate permission to view restricted fixture
              </label>
            </>
          )}
          <Button type="submit">Run SDK fixture</Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {output && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {output}
        </pre>
      )}
    </details>
  );
}
