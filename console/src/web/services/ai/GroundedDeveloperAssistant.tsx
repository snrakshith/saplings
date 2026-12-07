import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Review = { prompt: string; sources: { id: string; name: string; evidence: string }[] };

export function GroundedDeveloperAssistant({
  api,
  request,
  models,
}: {
  api: ReturnType<typeof consoleApi>;
  request: <T>(endpoint: string, body?: unknown) => Promise<T>;
  models: string[];
}) {
  const [topic, setTopic] = useState('billing');
  const [question, setQuestion] = useState('');
  const [model, setModel] = useState(models[0] ?? '');
  const [review, setReview] = useState<Review>();
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function invalidate() {
    setReview(undefined);
    setAnswer('');
    setError('');
  }
  return (
    <details className="panel">
      <summary>MCP grounded developer assistant</summary>
      <p>
        Review public catalog evidence before sending it to the selected application model. No
        application data or credentials are sent. Answers are advisory and never executed.
      </p>
      <fieldset disabled={busy}>
        <label className="field">
          Catalog topic
          <input
            value={topic}
            maxLength={80}
            onChange={(event) => {
              setTopic(event.target.value);
              invalidate();
            }}
          />
        </label>
        <label className="field">
          Developer question
          <textarea
            value={question}
            maxLength={800}
            onChange={(event) => {
              setQuestion(event.target.value);
              invalidate();
            }}
          />
        </label>
        <Button
          type="button"
          disabled={!question.trim() || !topic.trim()}
          onClick={async () => {
            invalidate();
            setBusy(true);
            try {
              setReview(
                await api<Review>('/developer-tools', 'POST', {
                  tool: 'prepare_developer_guidance',
                  arguments: { question, topic },
                }),
              );
            } catch (cause) {
              setError(message(cause));
            } finally {
              setBusy(false);
            }
          }}
        >
          Prepare evidence for review
        </Button>
        {review && (
          <>
            <h3>Catalog sources</h3>
            <ul>
              {review.sources.map((source) => (
                <li key={source.id}>
                  {source.id}: {source.name} — {source.evidence}
                </li>
              ))}
            </ul>
            <label className="field">
              Exact outgoing prompt
              <textarea readOnly value={review.prompt} rows={8} />
            </label>
            <label className="field">
              Assistant model
              <select value={model} onChange={(event) => setModel(event.target.value)}>
                {models.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              disabled={!model}
              onClick={async () => {
                if (
                  !window.confirm(
                    'Send the reviewed public evidence and question to the configured model? Charges may apply.',
                  )
                )
                  return;
                setBusy(true);
                setError('');
                setAnswer('');
                try {
                  const result = await request<{ text: string }>('/operations/ai', {
                    model,
                    prompt: review.prompt,
                    maxOutputTokens: 512,
                    key: crypto.randomUUID(),
                  });
                  setAnswer(result.text);
                } catch (cause) {
                  setError(message(cause));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Generate reviewed guidance
            </Button>
          </>
        )}
      </fieldset>
      <FormError error={error} />
      {answer && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {answer}
        </pre>
      )}
    </details>
  );
}
