import { useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../api.js';
import { FormError } from '../forms/FormError.js';
import { parseQualityEvidence, type QualityEvidence as Evidence } from './quality-evidence.js';

export function QualityEvidence() {
  const [evidence, setEvidence] = useState<Evidence>();
  const [filename, setFilename] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  return (
    <section className="panel">
      <h2>Quality evidence viewer</h2>
      <p>
        Open a CI coverage-summary.json, scanner SARIF or release preflight report.json. Files stay
        in this browser. Imported evidence is not authenticated or a release signoff.
      </p>
      <label className="field">
        CI evidence file
        <input
          ref={input}
          type="file"
          accept=".json,.sarif"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            const current = ++generation.current;
            setError('');
            setEvidence(undefined);
            setFilename('');
            if (!file) return;
            try {
              if (file.size > 2 * 1024 * 1024) throw new Error('Evidence exceeds 2 MiB.');
              const result = parseQualityEvidence(await file.text());
              if (current === generation.current) {
                setEvidence(result);
                setFilename(file.name);
              }
            } catch (error) {
              if (current === generation.current) setError(message(error));
            }
          }}
        />
      </label>
      <FormError error={error} />
      {evidence && (
        <>
          <p role="status">
            {filename} · {evidence.kind} · unverified import
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">Metric or check</th>
                <th scope="col">Recorded value</th>
              </tr>
            </thead>
            <tbody>
              {evidence.rows.map(({ name, value }) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              generation.current++;
              if (input.current) input.current.value = '';
              setEvidence(undefined);
              setFilename('');
              setError('');
            }}
          >
            Clear evidence
          </Button>
        </>
      )}
    </section>
  );
}
