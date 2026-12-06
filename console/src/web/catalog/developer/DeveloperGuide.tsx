import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function DeveloperGuide({
  api,
  projectId,
}: {
  api: ReturnType<typeof consoleApi>;
  projectId?: string;
}) {
  const [feedback, setFeedback] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [kind, setKind] = useState('search_capabilities');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<unknown>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <details className="panel">
      <summary>MCP developer guide</summary>
      <p>Search canonical package and feature metadata. This is not an autonomous AI agent.</p>
      <label className="field">
        Discovery tool
        <select
          value={kind}
          disabled={busy}
          onChange={(event) => {
            setKind(event.target.value);
            setResult(undefined);
          }}
        >
          <option value="search_capabilities">Search capabilities</option>
          <option value="get_package_api">Package integration reference</option>
          <option value="get_adapter_contract">Adapter contract</option>
        </select>
      </label>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!query.trim() || busy) return;
          setBusy(true);
          setError('');
          setResult(undefined);
          try {
            setResult(
              await api('/developer-tools', 'POST', {
                tool: kind,
                arguments:
                  kind === 'search_capabilities'
                    ? { query: query.trim(), limit: 20 }
                    : kind === 'get_package_api'
                      ? { package: query.trim() }
                      : { id: query.trim() },
              }),
            );
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          Search or exact identifier
          <input
            value={query}
            maxLength={128}
            required
            disabled={busy}
            onChange={(event) => {
              setQuery(event.target.value);
              setResult(undefined);
            }}
          />
        </label>
        <Button type="submit" disabled={busy || !query.trim()}>
          Run discovery
        </Button>
      </form>
      <FormError error={error} />
      {result !== undefined && (
        <>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '24rem',
              overflowY: 'auto',
            }}
          >
            {JSON.stringify(result, null, 2)}
          </pre>
          <Button type="button" onClick={() => download('developer-guidance.json', result)}>
            Download guidance
          </Button>
        </>
      )}
      {projectId && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (sending || !feedback.trim()) return;
            setSending(true);
            setFeedbackStatus('');
            try {
              await api('/projects/' + encodeURIComponent(projectId) + '/guide-feedback', 'POST', {
                topic: kind,
                text: feedback,
              });
              setFeedback('');
              setFeedbackStatus('Feedback submitted.');
            } catch (cause) {
              setFeedbackStatus(message(cause));
            } finally {
              setSending(false);
            }
          }}
        >
          <label className="field">
            Developer guide feedback (do not include credentials or personal data)
            <textarea
              value={feedback}
              maxLength={2000}
              disabled={sending}
              onChange={(event) => setFeedback(event.target.value)}
            />
          </label>
          <Button
            type="submit"
            disabled={
              sending || !feedback.trim() || new TextEncoder().encode(feedback).length > 2000
            }
          >
            Send feedback
          </Button>
          <p role="status">{feedbackStatus}</p>
        </form>
      )}
    </details>
  );
}
