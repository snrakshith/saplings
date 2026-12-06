import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, download, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

type Evidence = {
  repository: string;
  run: string;
  commit: string;
  status: string;
  conclusion: string | null;
  attempt: number | null;
  artifactAttemptVerified: false;
  artifactContentsVerified: false;
  jobs: {
    name: string;
    status: string;
    conclusion: string | null;
    durationMs: number | null;
    failedSteps: string[];
  }[];
  artifacts: {
    name: string;
    id: number | null;
    sizeBytes: number | null;
    digest: string | null;
    expired: boolean;
  }[];
};
export function GitHubEvidence({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [result, setResult] = useState<Evidence>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [verification, setVerification] = useState('');
  return (
    <section className="panel">
      <h2>Authenticated CI artifact inventory</h2>
      <p>
        Queries the host-configured GitHub repository using server-held credentials. A run must
        match the supplied commit. Artifact inventory is run-scoped; the originating attempt is
        unverified. Archive digests do not establish attempt provenance, extracted-file integrity,
        or release signatures.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setError('');
          setResult(undefined);
          setVerification('');
          try {
            setResult(
              await api<Evidence>(
                '/ci-evidence?' +
                  new URLSearchParams({
                    run: String(data.get('run')),
                    commit: String(data.get('commit')),
                    attempt: String(data.get('attempt')),
                  }),
              ),
            );
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            GitHub Actions run ID
            <input name="run" required pattern="[1-9][0-9]{0,15}" />
          </label>
          <label className="field">
            Exact commit SHA
            <input name="commit" required pattern="[a-f0-9]{40}" />
          </label>
          <label className="field">
            Exact run attempt
            <input name="attempt" required pattern="[1-9][0-9]{0,7}" inputMode="numeric" />
          </label>
          <Button type="submit">Fetch authenticated inventory</Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {result && (
        <>
          <p role="status">
            {result.repository} · run {result.run} · attempt {result.attempt ?? 'unknown'} ·{' '}
            {result.status} ·{' '}
            {result.conclusion ?? 'No conclusion'}
          </p>
          <h3>Exact-attempt job scorecard</h3>
          <table>
            <thead>
              <tr>
                <th>Job</th>
                <th>Conclusion</th>
                <th>Duration</th>
                <th>Failed steps</th>
              </tr>
            </thead>
            <tbody>
              {result.jobs.map((job, index) => (
                <tr key={index}>
                  <td>{job.name}</td>
                  <td>{job.conclusion ?? job.status}</td>
                  <td>
                    {job.durationMs === null
                      ? 'Not recorded'
                      : Math.round(job.durationMs / 1000) + 's'}
                  </td>
                  <td>{job.failedSteps.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {JSON.stringify(result, null, 2)}
          </pre>
          <label className="field">
            Check a downloaded artifact ZIP (max 32 MiB)
            <input
              type="file"
              accept=".zip"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                setVerification('');
                if (!file) return;
                if (file.size > 32 * 1024 * 1024) {
                  setVerification('Archive exceeds 32 MiB.');
                  return;
                }
                try {
                  const hash = new Uint8Array(
                    await crypto.subtle.digest('SHA-256', await file.arrayBuffer()),
                  );
                  const digest =
                    'sha256:' +
                    Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
                  const matches = result.artifacts.filter(
                    (artifact) => artifact.digest === digest && !artifact.expired,
                  );
                  setVerification(
                    matches.length
                      ? 'Archive digest matches run inventory (attempt unverified): ' +
                          matches.map((artifact) => artifact.name).join(', ')
                      : 'No current artifact digest matches.',
                  );
                } catch {
                  setVerification('Could not verify archive.');
                }
              }}
            />
          </label>
          {verification && <p role="status">{verification}</p>}
          <Button
            type="button"
            variant="outlined"
            onClick={() => download('github-ci-inventory.json', result)}
          >
            Export inventory
          </Button>
        </>
      )}
    </section>
  );
}
