import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import {
  examples,
  invalidExamples,
  validateExample,
  type ValidationExample,
} from '../validation-playground.js';

export function ValidationPlayground() {
  const [example, setExample] = useState<ValidationExample>('profile');
  const [text, setText] = useState(examples.profile);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel">
      <h2>Validation playground</h2>
      <p>
        Run real Saplings native schemas against sample JSON locally. These are fixed educational
        examples, not arbitrary code execution or a production policy editor.
      </p>
      <label className="field">
        Schema example
        <select
          value={example}
          disabled={busy}
          onChange={(event) => {
            const selected = event.target.value as ValidationExample;
            setExample(selected);
            setText(examples[selected]);
            setOutput('');
            setError('');
          }}
        >
          {Object.keys(examples).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Sample JSON
        <textarea
          rows={5}
          disabled={busy}
          maxLength={32768}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOutput('');
            setError('');
          }}
        />
      </label>
      <Button
        type="button"
        disabled={busy}
        onClick={() => {
          setText(invalidExamples[example]);
          setOutput('');
          setError('');
        }}
      >
        Load invalid fixture
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={() => {
          setText(examples[example]);
          setOutput('');
          setError('');
        }}
      >
        Load valid fixture
      </Button>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          setOutput('');
          try {
            setOutput(JSON.stringify(await validateExample(example, text), null, 2));
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Validating…' : 'Validate JSON'}
      </Button>
      <FormError error={error} />
      {output && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {output}
        </pre>
      )}
    </section>
  );
}
