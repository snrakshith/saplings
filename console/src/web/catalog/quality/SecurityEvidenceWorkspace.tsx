import { FeatureOverview, EmptyFeature } from '../../components/FeatureOverview.js';
import { workspaceEnvironments } from '../../app/workspace/workspace-context.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { RuntimeSecurityWorkspace } from './RuntimeSecurityWorkspace.js';
import { message, type consoleApi } from '../../api.js';

type Finding = {
  id: string;
  scanId: string;
  commit: string;
  kind: string;
  severity: string;
  rule: string;
  revision: number;
  proofEpoch: number;
  status: string;
  owner: string | null;
  dueAt: number | null;
  package?: string;
  version?: string;
  remediation?: string;
  advisory?: string;
  imageDigest?: string;
  resource?: string;
  endpoint?: string;
  proof: unknown;
  exception: unknown;
  exceptionActive: boolean;
  history: unknown[];
};
type Page = { items: Finding[]; next: string | null };
type Scan = { id: string; kind: string; commit: string; digest: string; created: number };
type Action = 'assign' | 'transition' | 'proof' | 'request-exception' | 'approve-exception';
export function SecurityEvidenceWorkspace({
  api,
  operator,
  projectId,
  environment,
  tenantId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
  environment?: string;
  tenantId?: string;
}) {
  const allowed = ['development', 'staging', 'production'].filter((env) =>
    workspaceEnvironments(operator, projectId).includes(env),
  );
  const env = environment ?? '';
  if (!allowed.includes(env))
    return (
      <section className="panel">
        <h2>Security evidence</h2>
        <EmptyFeature title="Select a security evidence environment">
          Choose an authorized development, staging or production environment in Workspace context.
        </EmptyFeature>
      </section>
    );
  return (
    <section className="panel" aria-label="Security evidence">
      <FeatureOverview
        title="Security evidence and remediation"
        scope={'Guardian · ' + env}
        description="Review scanner inventory, remediation, exceptions and release evidence. Runtime findings and imported evidence are separate."
      />
      <RuntimeSecurityWorkspace
        key={projectId + ':' + env + ':' + operator.id}
        api={api}
        projectId={projectId}
        environment={env}
        selectedTenantId={tenantId}
        fixedScope
      />
      <ScopedSecurity
        key={projectId + ':' + env + ':' + operator.id}
        api={api}
        operator={operator}
        base={'/projects/' + encodeURIComponent(projectId) + '/security-evidence/' + env + '/'}
      />
    </section>
  );
}
function ScopedSecurity({
  api,
  operator,
  base,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  base: string;
}) {
  const [page, setPage] = useState<Page>();
  const [scans, setScans] = useState<Scan[]>([]);
  const [releases, setReleases] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Finding>();
  const [action, setAction] = useState<Action>('assign');
  const [severity, setSeverity] = useState('');
  const [findingQuery, setFindingQuery] = useState('');
  const visibleFindings = (page?.items ?? []).filter(
    (finding) =>
      (!severity || finding.severity === severity) &&
      [finding.rule, finding.kind, finding.status, finding.owner, finding.package, finding.commit]
        .join(' ')
        .toLowerCase()
        .includes(findingQuery.trim().toLowerCase()),
  );
  const [kind, setKind] = useState('sast');
  const [commit, setCommit] = useState('');
  const [file, setFile] = useState<File>();
  const canOperate = ['admin', 'operator'].includes(operator.role);
  const canChange = canOperate || operator.role === 'editor';
  const actions: Action[] = canOperate
    ? ['assign', 'transition', 'proof', 'request-exception', 'approve-exception']
    : ['assign', 'transition', 'request-exception'];
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function load(after?: string) {
    setSelected(undefined);
    setPage(undefined);
    setScans([]);
    setReleases(undefined);
    const [p, s, r] = await Promise.all([
      api<Page>(base + 'findings' + (after ? '?after=' + encodeURIComponent(after) : '')),
      api<Scan[]>(base + 'scans'),
      api(base + 'releases'),
    ]);
    setPage(p);
    setScans(s);
    setReleases(r);
  }
  return (
    <>
      <p>
        Imported scanner evidence is unverified. Remediation status, proof and exceptions are
        separate; none certifies a release.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <FeatureOverview
        title="Scanner inventory"
        description="Load the current evidence page. Metrics count only the loaded records."
        metrics={[
          { label: 'Findings on page', value: page?.items.length ?? '—' },
          {
            label: 'Critical or high on page',
            value: page
              ? page.items.filter((item) =>
                  ['critical', 'high'].includes(item.severity.toLowerCase()),
                ).length
              : '—',
          },
          { label: 'Loaded scans', value: page ? scans.length : '—' },
        ]}
        actions={
          <Button disabled={busy} type="button" onClick={() => void run(() => load())}>
            Load security inventory
          </Button>
        }
      />
      {canOperate && (
        <form
          className="feature-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              if (!file || file.size > 2 * 1024 * 1024)
                throw Error('Select a scanner JSON file up to 2 MiB.');
              let artifact = await file.text();
              // A secret scanner file never leaves the browser: send only one empty object per finding.
              if (kind === 'secret') {
                let rows: unknown;
                try {
                  rows = JSON.parse(artifact);
                } catch {
                  throw Error('Invalid secret scanner JSON.');
                }
                if (!Array.isArray(rows) || rows.length > 500)
                  throw Error('Invalid secret scan inventory.');
                artifact = JSON.stringify(rows.map(() => ({})));
              }
              await api(base + 'ingest', 'POST', { kind, commit, artifact });
              setFile(undefined);
              await load();
              setNotice('Unverified scanner inventory recorded.');
            });
          }}
        >
          <fieldset disabled={busy}>
            <legend>Import scanner report</legend>
            <label className="field">
              Scanner type
              <select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setFile(undefined);
                }}
              >
                {['sast', 'dependency', 'secret', 'container', 'iac', 'dast'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Exact commit
              <input
                required
                pattern="[a-f0-9]{40}"
                value={commit}
                onChange={(e) => setCommit(e.target.value)}
              />
            </label>
            <label className="field">
              Scanner JSON or SARIF
              <input
                key={kind}
                type="file"
                accept=".json,.sarif"
                onChange={(e) => setFile(e.target.files?.[0])}
              />
            </label>
            <Button type="submit" disabled={!file}>
              Import projected findings
            </Button>
          </fieldset>
        </form>
      )}
      {page && (
        <>
          <div className="fields">
            <label className="field">
              Search findings
              <input
                type="search"
                value={findingQuery}
                onChange={(event) => setFindingQuery(event.target.value)}
              />
            </label>
            <label className="field">
              Filter severity
              <select value={severity} onChange={(event) => setSeverity(event.target.value)}>
                <option value="">All severities</option>
                {Array.from(new Set(page.items.map((item) => item.severity)))
                  .sort()
                  .map((item) => (
                    <option key={item}>{item}</option>
                  ))}
              </select>
            </label>
          </div>
          <p role="status">
            {visibleFindings.length} of {page.items.length} findings on this page
          </p>
          {!visibleFindings.length && (
            <EmptyFeature title="No matching findings">
              No findings match the current page filters.
            </EmptyFeature>
          )}
          <div
            className="feature-table-scroll"
            role="region"
            aria-label="Scanner findings table"
            tabIndex={0}
          >
            <table>
              <caption>Findings (50 per page)</caption>
              <thead>
                <tr>
                  <th>Scanner / rule</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th>Evidence</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleFindings.map((f) => (
                  <tr key={f.id}>
                    <td>
                      {f.kind} / {f.rule}
                    </td>
                    <td>
                      <span className="feature-tag">{f.severity}</span>
                    </td>
                    <td>
                      {f.status}
                      {f.exceptionActive ? ' / exception active' : ''}
                    </td>
                    <td>
                      {f.owner ?? 'Unassigned'}
                      {f.dueAt ? ' / ' + new Date(f.dueAt).toISOString() : ''}
                    </td>
                    <td>
                      {[
                        f.package,
                        f.advisory,
                        f.version,
                        f.remediation,
                        f.imageDigest,
                        f.resource,
                        f.endpoint,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                      <p>{f.commit}</p>
                    </td>
                    <td>
                      <Button type="button" onClick={() => setSelected(f)}>
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.next && (
            <Button disabled={busy} type="button" onClick={() => void run(() => load(page.next!))}>
              Next findings
            </Button>
          )}
        </>
      )}
      {selected && (
        <fieldset disabled={busy}>
          <legend>Finding details</legend>
          <p>
            {selected.id} · {selected.status} · revision {selected.revision} · proof epoch{' '}
            {selected.proofEpoch}
          </p>
          <pre>
            {JSON.stringify(
              { proof: selected.proof, exception: selected.exception, history: selected.history },
              null,
              2,
            )}
          </pre>
          {canChange && (
            <form
              key={selected.id + ':' + action}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                void run(async () => {
                  const input: Record<string, unknown> = {
                    id: selected.id,
                    revision: selected.revision,
                  };
                  if (action === 'assign') {
                    input.owner = data.get('owner');
                    input.dueAt = Date.parse(String(data.get('dueAt')));
                  }
                  if (action === 'transition') input.status = data.get('status');
                  if (action === 'proof') {
                    input.scanId = data.get('scanId');
                    const attestation = String(data.get('attestation') ?? '').trim();
                    if (attestation) input.attestation = JSON.parse(attestation);
                  }
                  if (action === 'request-exception') {
                    input.reason = data.get('reason');
                    input.expiresAt = Date.parse(String(data.get('expiresAt')));
                  }
                  await api(base + action, 'POST', input);
                  await load();
                  setNotice('Finding updated.');
                });
              }}
            >
              <label className="field">
                Action
                <select value={action} onChange={(e) => setAction(e.target.value as Action)}>
                  {actions.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              {action === 'assign' && (
                <>
                  <label className="field">
                    Project team ID
                    <input required name="owner" />
                  </label>
                  <label className="field">
                    Due date
                    <input required name="dueAt" type="datetime-local" />
                  </label>
                </>
              )}
              {action === 'transition' && (
                <label className="field">
                  Status
                  <select name="status">
                    <option>open</option>
                    <option>in-progress</option>
                    <option>resolved</option>
                  </select>
                </label>
              )}
              {action === 'proof' && (
                <>
                  <label className="field">
                    Later scanner observation
                    <select required name="scanId">
                      <option value="">Select scan</option>
                      {scans
                        .filter((s) => s.kind === selected.kind && s.commit !== selected.commit)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.commit} · {s.id}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    Signed remediation attestation JSON (optional; unsigned remains unverified)
                    <textarea name="attestation" rows={5} />
                  </label>
                </>
              )}
              {action === 'request-exception' && (
                <>
                  <label className="field">
                    Reason (do not include secrets)
                    <textarea required name="reason" minLength={10} maxLength={500} />
                  </label>
                  <label className="field">
                    Expiry (within 30 days)
                    <input required name="expiresAt" type="datetime-local" />
                  </label>
                </>
              )}
              <Button type="submit">Apply reviewed change</Button>
            </form>
          )}
        </fieldset>
      )}
      {page && (
        <table>
          <caption>Recent scan observations</caption>
          <thead>
            <tr>
              <th>ID</th>
              <th>Kind</th>
              <th>Commit</th>
              <th>Digest or opaque receipt</th>
            </tr>
          </thead>
          <tbody>
            {scans.map((s) => (
              <tr key={s.id}>
                <td>{s.id}</td>
                <td>{s.kind}</td>
                <td>{s.commit}</td>
                <td>{s.digest}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {operator.role === 'admin' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void run(async () => {
              await api(base + 'associate-release', 'POST', {
                releaseId: data.get('releaseId'),
                run: data.get('run'),
                commit: data.get('commit'),
                attempt: data.get('attempt'),
                artifactId: Number(data.get('artifactId')),
                ...(String(data.get('attestation') ?? '').trim()
                  ? { attestation: JSON.parse(String(data.get('attestation'))) }
                  : {}),
              });
              await load();
              setNotice('Release evidence association recorded; contents not verified.');
            });
          }}
        >
          <fieldset disabled={busy}>
            <legend>Associate authenticated CI artifact with release</legend>
            <label className="field">
              Release ID
              <input required name="releaseId" />
            </label>
            <label className="field">
              Run ID
              <input required name="run" pattern="[1-9][0-9]{0,15}" />
            </label>
            <label className="field">
              Commit
              <input required name="commit" pattern="[a-f0-9]{40}" />
            </label>
            <label className="field">
              Exact run attempt
              <input required name="attempt" pattern="[1-9][0-9]{0,7}" />
            </label>
            <label className="field">
              Artifact ID
              <input required name="artifactId" pattern="[1-9][0-9]{0,15}" />
            </label>
            <label className="field">
              Signed source provenance JSON (optional)
              <textarea name="attestation" rows={5} />
            </label>
            <Button type="submit">Associate evidence</Button>
          </fieldset>
        </form>
      )}
      {releases !== undefined && (
        <>
          <h3>Release evidence associations</h3>
          <pre>{JSON.stringify(releases, null, 2)}</pre>
        </>
      )}
    </>
  );
}
