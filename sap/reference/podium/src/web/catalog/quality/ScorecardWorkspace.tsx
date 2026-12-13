import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { download, message, parseJson, type consoleApi } from '../../api.js';

type Rule = {
  metric: string;
  source: string;
  context: string;
  threshold: number;
  maxAgeMs: number;
  maxRegression: number;
};
type Policy = { revision: number; rules: Rule[]; digest: string; author: string; state: string };
type PolicyState = {
  latest: number;
  active: number | null;
  latestPolicy: Policy | null;
  activePolicy: Policy | null;
};
type Observation = {
  commit: string;
  value: number;
  unit: string;
  observedAt: number;
  expiresAt: number;
  artifactDigest: string;
  unavailable?: boolean;
  details?: Record<string, unknown>;
};
type Report = {
  commit: string;
  environment: string;
  status: string;
  policy: Policy | null;
  controls?: {
    control: string;
    status: string;
    evidenceId: string | null;
    artifactDigest: string | null;
  }[];
  rows: { rule: Rule; status: string; unit: string; evidence: Observation | null }[];
};
const sample = [
  {
    metric: 'coverage.lines',
    source: 'runner',
    context: 'unit',
    threshold: 80,
    maxAgeMs: 86400000,
    maxRegression: 5,
  },
];

export function ScorecardWorkspace({
  api,
  operator,
  projectId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
}) {
  const allowed = ['development', 'staging', 'production'].filter(
    (env) =>
      operator.role === 'admin' || !operator.environments || operator.environments.includes(env),
  );
  const [environment, setEnvironment] = useState(allowed[0] ?? '');
  const [releases, setReleases] = useState<{ id: string; name: string; version: string }[]>([]);
  const [release, setRelease] = useState('');
  const [releaseResult, setReleaseResult] = useState<{
    head: { commit: string; repository: string; ref: string };
    report: Report;
    checklist: { requiredGates: { id: string; status: string }[]; requiredGateStatus: string };
  }>();
  const [commit, setCommit] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [baseline, setBaseline] = useState('');
  const [policy, setPolicy] = useState<PolicyState>();
  const [rules, setRules] = useState(JSON.stringify(sample, null, 2));
  const [envelope, setEnvelope] = useState('');
  const [report, setReport] = useState<Report>();
  const [trend, setTrend] = useState<{ items: Observation[] }>();
  const [comparison, setComparison] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const base = '/projects/' + encodeURIComponent(projectId) + '/scorecards/' + environment;
  const canEdit = ['admin', 'editor'].includes(operator.role);
  const canReview = ['admin', 'operator'].includes(operator.role);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function loadPolicy() {
    const result = await api<PolicyState>(base + '/policy');
    setPolicy(result);
    setRules(JSON.stringify(result.latestPolicy?.rules ?? sample, null, 2));
  }
  async function loadReleases() {
    const result = await api<{
      items: { id: string; name: string; version: string }[];
      next: string | null;
    }>('/projects/' + encodeURIComponent(projectId) + '/software-releases');
    setReleases(result.items);
    setRelease('');
    setReleaseResult(undefined);
    setReport(undefined);
    setTrend(undefined);
    setComparison(undefined);
    if (result.next) setNotice('First 50 releases listed; enter another release ID directly.');
  }
  async function loadRelease() {
    setReport(undefined);
    setReleaseResult(undefined);
    setTrend(undefined);
    setComparison(undefined);
    const q = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
    const value = await api<NonNullable<typeof releaseResult>>(
      base + '/release/' + encodeURIComponent(release) + '?' + q,
    );
    setReleaseResult(value);
    setReport(value.report);
    setCommit(value.head.commit);
  }
  async function loadReport() {
    setReleaseResult(undefined);
    setReport(undefined);
    setTrend(undefined);
    setComparison(undefined);
    setReport(
      await api<Report>(
        base +
          '/report?' +
          new URLSearchParams({ commit, ...(from ? { from } : {}), ...(to ? { to } : {}) }),
      ),
    );
  }
  if (!allowed.length)
    return (
      <section className="panel">
        <h2>Quality scorecards</h2>
        <p>No authorized scorecard environment.</p>
      </section>
    );
  return (
    <section className="panel" aria-label="Project quality scorecards">
      <h2>Quality scorecards</h2>
      <p>
        Advisory measurements for an exact commit and environment. Not a release gate or deployment
        certification.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={busy}>
        <legend>Scope</legend>
        <label className="field">
          Environment
          <select
            value={environment}
            onChange={(e) => {
              setEnvironment(e.target.value);
              setReleaseResult(undefined);
              setPolicy(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
              setEnvelope('');
              setRules(JSON.stringify(sample, null, 2));
            }}
          >
            {allowed.map((env) => (
              <option key={env}>{env}</option>
            ))}
          </select>
        </label>
        <Button type="button" onClick={() => void run(loadReleases)}>
          Load software releases
        </Button>
        <label className="field">
          Software release
          <select
            value={releases.some((r) => r.id === release) ? release : ''}
            onChange={(e) => {
              setRelease(e.target.value);
              setReleaseResult(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
            }}
          >
            <option value="">Select a release</option>
            {releases.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} {r.version}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Release ID
          <input
            value={release}
            maxLength={36}
            onChange={(e) => {
              setRelease(e.target.value);
              setReleaseResult(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
            }}
          />
        </label>
        <label className="field">
          Report from (UTC)
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setReleaseResult(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
            }}
          />
        </label>
        <label className="field">
          Report through (UTC)
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setReleaseResult(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
            }}
          />
        </label>
        <Button type="button" disabled={!release} onClick={() => void run(loadRelease)}>
          Evaluate verified release head
        </Button>
        <label className="field">
          Exact commit SHA
          <input
            value={commit}
            maxLength={40}
            onChange={(e) => {
              setCommit(e.target.value);
              setReleaseResult(undefined);
              setReport(undefined);
              setTrend(undefined);
              setComparison(undefined);
            }}
          />
        </label>
        <Button type="button" onClick={() => void run(loadPolicy)}>
          Load policy
        </Button>
        <Button
          type="button"
          disabled={!/^[a-f0-9]{40}$/.test(commit)}
          onClick={() => void run(loadReport)}
        >
          Evaluate commit
        </Button>
      </fieldset>
      {policy && (
        <fieldset disabled={busy}>
          <legend>Scorecard policy</legend>
          <p>
            Latest revision {policy.latest} · active {policy.active ?? 'none'}
          </p>
          {policy.latestPolicy && (
            <p>
              Author: {policy.latestPolicy.author} · {policy.latestPolicy.state} · digest{' '}
              {policy.latestPolicy.digest}
            </p>
          )}
          <label className="field">
            Rules (JSON)
            <textarea
              rows={8}
              readOnly={!canEdit}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
            />
          </label>
          {canEdit && (
            <Button
              type="button"
              onClick={() =>
                void run(async () => {
                  await api(base + '/draft', 'POST', {
                    expected: policy.latest,
                    rules: parseJson(rules, 'Rules'),
                  });
                  await loadPolicy();
                  setReleaseResult(undefined);
                  setReport(undefined);
                  setTrend(undefined);
                  setComparison(undefined);
                  setNotice('Draft saved. Independent approval required.');
                })
              }
            >
              Save draft
            </Button>
          )}
          {canReview &&
            policy.latestPolicy?.state === 'draft' &&
            policy.latestPolicy.author !== operator.id && (
              <>
                <pre>{JSON.stringify(policy.latestPolicy.rules, null, 2)}</pre>
                <Button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      await api(base + '/approve', 'POST', {
                        revision: policy.latest,
                        digest: policy.latestPolicy!.digest,
                      });
                      await loadPolicy();
                      setReleaseResult(undefined);
                      setReport(undefined);
                      setTrend(undefined);
                      setComparison(undefined);
                      setNotice('Policy approved.');
                    })
                  }
                >
                  Approve stored draft
                </Button>
              </>
            )}
        </fieldset>
      )}
      {canReview && (
        <fieldset disabled={busy}>
          <legend>Verify signed evidence</legend>
          <p>
            Use a host-trusted Ed25519 signing key. Raw artifacts and signatures are not persisted.
          </p>
          <label className="field">
            Signed envelope JSON
            <textarea rows={6} value={envelope} onChange={(e) => setEnvelope(e.target.value)} />
          </label>
          <Button
            type="button"
            disabled={!envelope.trim()}
            onClick={() =>
              void run(async () => {
                const result = await api<{ added: number; duplicate: boolean }>(
                  base + '/ingest',
                  'POST',
                  parseJson(envelope, 'Evidence'),
                );
                setEnvelope('');
                setReleaseResult(undefined);
                setReport(undefined);
                setTrend(undefined);
                setComparison(undefined);
                setNotice(
                  result.duplicate
                    ? 'Evidence already recorded.'
                    : result.added + ' verified metrics recorded.',
                );
              })
            }
          >
            Verify and record
          </Button>
        </fieldset>
      )}
      {releaseResult && (
        <section>
          <h3>Verified repository head</h3>
          <p>
            {releaseResult.head.repository} · {releaseResult.head.ref} · {releaseResult.head.commit}
          </p>
          <h4>Required release gates: {releaseResult.checklist.requiredGateStatus}</h4>
          <p>Reported gate evidence is not an independent release certification.</p>
          <table>
            <caption>Canonical current-head gate checklist</caption>
            <thead>
              <tr>
                <th>Gate</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {releaseResult.checklist.requiredGates.map((g) => (
                <tr key={g.id}>
                  <td>{g.id}</td>
                  <td>{g.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button
            type="button"
            disabled={busy}
            onClick={() => download('current-head-checklist.json', releaseResult.checklist)}
          >
            Download current-head checklist
          </Button>
        </section>
      )}
      {report && (
        <>
          <h3>Advisory result: {report.status}</h3>
          <p>
            Project {projectId} · policy revision {report.policy?.revision ?? 'none'} · commit{' '}
            {report.commit}
          </p>
          <p>Historical trends use the selected report date window.</p>
          <label className="field">
            Comparison baseline commit
            <input
              maxLength={40}
              value={baseline}
              onChange={(e) => {
                setBaseline(e.target.value);
                setComparison(undefined);
              }}
            />
          </label>
          <table>
            <caption>Exact scope and current evidence</caption>
            <thead>
              <tr>
                <th>Metric / context</th>
                <th>Value / threshold</th>
                <th>State</th>
                <th>History</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={JSON.stringify([row.rule.metric, row.rule.source, row.rule.context])}>
                  <th scope="row">
                    {row.rule.metric} · {row.rule.source} · {row.rule.context}
                  </th>
                  <td>
                    {row.evidence?.unavailable ? 'Unknown' : (row.evidence?.value ?? '—')} /{' '}
                    {row.rule.threshold} {row.unit}
                  </td>
                  <td>
                    {row.status}
                    {row.evidence && (
                      <>
                        <br />
                        {new Date(row.evidence.observedAt).toISOString()}
                        {row.evidence.details && (
                          <details>
                            <summary>Evidence details</summary>
                            <pre>{JSON.stringify(row.evidence.details, null, 2)}</pre>
                          </details>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    <Button
                      disabled={busy}
                      type="button"
                      onClick={() =>
                        void run(async () => {
                          const q = new URLSearchParams({
                            metric: row.rule.metric,
                            source: row.rule.source,
                            context: row.rule.context,
                            ...(from ? { from } : {}),
                            ...(to ? { to } : {}),
                          });
                          setTrend(await api(base + '/trend?' + q));
                          setComparison(undefined);
                        })
                      }
                    >
                      Trend
                    </Button>
                    <Button
                      disabled={busy || !/^[a-f0-9]{40}$/.test(baseline)}
                      type="button"
                      onClick={() =>
                        void run(async () => {
                          const q = new URLSearchParams({
                            metric: row.rule.metric,
                            source: row.rule.source,
                            context: row.rule.context,
                            baseline,
                            current: report.commit,
                          });
                          setComparison(await api(base + '/compare?' + q));
                        })
                      }
                    >
                      Compare
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!!report.controls?.length && (
            <table>
              <caption>Compliance control evidence</caption>
              <thead>
                <tr>
                  <th>Control</th>
                  <th>Status</th>
                  <th>Evidence digest</th>
                </tr>
              </thead>
              <tbody>
                {report.controls.map((control, i) => (
                  <tr key={i}>
                    <td>{control.control}</td>
                    <td>{control.status}</td>
                    <td>{control.artifactDigest ?? 'Missing'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Button
            disabled={busy}
            type="button"
            onClick={() =>
              void run(async () => {
                download(
                  'release-advisory-checklist.json',
                  await api(base + '/checklist?commit=' + report.commit),
                );
              })
            }
          >
            Download advisory acceptance checklist
          </Button>
          <Button
            disabled={busy}
            type="button"
            onClick={() =>
              void run(async () => {
                download('scorecard.json', await api(base + '/export?commit=' + report.commit));
              })
            }
          >
            Export evidence report
          </Button>
        </>
      )}
      {trend && (
        <>
          <div aria-label="Test pass-rate trend">
            {[...trend.items]
              .reverse()
              .filter(
                (item) =>
                  item.unit === '%' &&
                  item.details &&
                  typeof item.details.passed === 'number' &&
                  typeof item.details.skipped === 'number',
              )
              .map((item, i) => (
                <div key={i}>
                  <span>
                    {new Date(item.observedAt).toISOString()} ·{' '}
                    {item.unavailable ? 'Unknown' : item.value.toFixed(1) + '%'}
                  </span>
                  {!item.unavailable && <meter min={0} max={100} value={item.value} />}
                  <span>
                    {' '}
                    Passed {String(item.details?.passed)} · Failed {String(item.details?.failed)} ·
                    Skipped {String(item.details?.skipped)}
                  </span>
                </div>
              ))}
          </div>
          <table>
            <caption>Comparable historical observations (up to 50)</caption>
            <thead>
              <tr>
                <th>Commit</th>
                <th>Value</th>
                <th>Observed UTC</th>
              </tr>
            </thead>
            <tbody>
              {trend.items.map((item, i) => (
                <tr key={item.commit + ':' + item.observedAt + ':' + i}>
                  <td>{item.commit}</td>
                  <td>
                    {item.unavailable ? 'Unknown' : item.value} {item.unit}
                  </td>
                  <td>{new Date(item.observedAt).toISOString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {comparison !== undefined && <pre>{JSON.stringify(comparison, null, 2)}</pre>}
    </section>
  );
}
