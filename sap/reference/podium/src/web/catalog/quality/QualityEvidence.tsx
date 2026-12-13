import { useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import {
  compareQualityEvidence,
  parseQualityEvidence,
  type QualityEvidence as Evidence,
} from '../quality-evidence.js';

export function QualityEvidence() {
  const [evidence, setEvidence] = useState<Evidence>();
  const [filename, setFilename] = useState('');
  const [digest, setDigest] = useState('');
  const [baseline, setBaseline] = useState<{ evidence: Evidence; digest: string }>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  return (
    <section className="panel">
      <h2>Quality evidence viewer</h2>
      <p>
        Open a CI coverage-summary.json, scanner SARIF, release preflight report.json or console
        evidence manifest, browser acceptance report or local load benchmark. Files stay in this
        browser. Imported evidence is not authenticated or a release signoff.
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
            setDigest('');
            if (!file) return;
            try {
              if (file.size > 2 * 1024 * 1024) throw new Error('Evidence exceeds 2 MiB.');
              const bytes = await file.arrayBuffer();
              const result = parseQualityEvidence(new TextDecoder().decode(bytes));
              const hash = await crypto.subtle.digest('SHA-256', bytes);
              const hex = Array.from(new Uint8Array(hash), (value) =>
                value.toString(16).padStart(2, '0'),
              ).join('');
              if (current === generation.current) {
                setEvidence(result);
                setFilename(file.name);
                setDigest(hex);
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
          <p style={{ overflowWrap: 'anywhere' }}>SHA-256: {digest}</p>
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
          <Button type="button" onClick={() => setBaseline({ evidence, digest })}>
            Use as comparison baseline
          </Button>
          {baseline && baseline.evidence.kind === evidence.kind && (
            <>
              <h3>Comparison with baseline</h3>
              <p style={{ overflowWrap: 'anywhere' }}>Baseline SHA-256: {baseline.digest}</p>
              <p>Content comparison only; neither artifact is authenticated.</p>
              <table>
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th>Previous</th>
                    <th>Current</th>
                    <th>Changed</th>
                  </tr>
                </thead>
                <tbody>
                  {compareQualityEvidence(baseline.evidence, evidence).map((row) => (
                    <tr key={row.name}>
                      <th scope="row">{row.name}</th>
                      <td>{row.before}</td>
                      <td>{row.after}</td>
                      <td>{row.changed ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {baseline && baseline.evidence.kind !== evidence.kind && (
            <p>Load the same evidence format to compare with the baseline.</p>
          )}
          {baseline && (
            <Button type="button" variant="outlined" onClick={() => setBaseline(undefined)}>
              Clear comparison baseline
            </Button>
          )}
          <Button
            type="button"
            variant="outlined"
            onClick={() => {
              generation.current++;
              if (input.current) input.current.value = '';
              setEvidence(undefined);
              setFilename('');
              setDigest('');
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
