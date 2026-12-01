import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { examples, validateExample, type ValidationExample } from './validation-playground.js';

export function ValidationPlayground() {
  const [example, setExample] = useState<ValidationExample>('profile');
  const [text, setText] = useState(examples.profile);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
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
        onClick={() => {
          setError('');
          setOutput('');
          try {
            setOutput(JSON.stringify(validateExample(example, text), null, 2));
          } catch (error) {
            setError(message(error));
          }
        }}
      >
        Validate JSON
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
