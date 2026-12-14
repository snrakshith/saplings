import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { EnvironmentPlatformDraft } from '../../../contracts.js';
import type { Environment } from '../../../environments.js';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { changedPaths } from './environment-comparison.js';

type Comparison = {
  left: string;
  right: string;
  revisions: [number | null, number | null];
  paths: string[];
};

export function EnvironmentComparison({
  api,
  path,
  allowed,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  allowed: Environment[];
}) {
  const [left, setLeft] = useState<Environment>(allowed[0] ?? 'development');
  const [right, setRight] = useState<Environment>(allowed[1] ?? 'staging');
  const [result, setResult] = useState<Comparison>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (allowed.length < 2) return null;
  const valid = left !== right && allowed.includes(left) && allowed.includes(right);
  async function compare() {
    if (!valid || busy) return;
    setBusy(true);
    setResult(undefined);
    setError('');
    try {
      const read = (environment: Environment) =>
        api<{ draft: EnvironmentPlatformDraft | null }>(
          path + '/environments/' + environment + '/platform',
        );
      const [a, b] = await Promise.all([read(left), read(right)]);
      setResult({
        left,
        right,
        revisions: [a.draft?.revision ?? null, b.draft?.revision ?? null],
        paths: a.draft && b.draft ? changedPaths(a.draft.config, b.draft.config) : [],
      });
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="panel">
      <summary>Compare environment drafts</summary>
      <p>Compare saved native revisions without displaying values or applying changes.</p>
      <fieldset disabled={busy}>
        <label className="field">
          Source environment
          <select
            value={left}
            onChange={(event) => {
              setLeft(allowed.find((item) => item === event.target.value) ?? allowed[0]);
              setResult(undefined);
            }}
          >
            {allowed.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Comparison environment
          <select
            value={right}
            onChange={(event) => {
              setRight(allowed.find((item) => item === event.target.value) ?? allowed[1]);
              setResult(undefined);
            }}
          >
            {allowed.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <Button type="button" disabled={!valid} onClick={() => void compare()}>
          Compare saved drafts
        </Button>
      </fieldset>
      <FormError error={error} />
      {result && (
        <>
          <p role="status">
            {result.left}: {result.revisions[0] ?? 'Not saved'} · {result.right}:{' '}
            {result.revisions[1] ?? 'Not saved'}
          </p>
          {result.revisions.some((revision) => revision === null) ? (
            <p>Both environments need saved drafts before differences can be calculated.</p>
          ) : (
            <>
              <p>{result.paths.length} changed paths (maximum 200).</p>
              <ul>
                {result.paths.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </details>
  );
}
