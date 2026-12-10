import { useEffect, useState } from 'react';
import { type consoleApi, message } from '../../api.js';

type Candidate = {
  template: string;
  version: string;
  templateDigest: string;
  reviewSha256: string;
};
type Review = {
  templateDigest: string;
  reviewSha256: string;
  template: string;
  version: string;
  release: string;
  digest: string;
  fileCount: number;
  commands: string[];
  packages: { name: string; version: string | null; reason: string | null }[];
};
type Wizard = {
  revision: number;
  pin: {
    reviewSha256?: string;
    templateDigest?: string;
    version: string;
    release: string;
    digest: string;
    completed: string[];
    target: { project: string; environment: string; namespace: string; name: string } | null;
  } | null;
};
type Progress = {
  state: string;
  steps: {
    stage: string;
    state: string;
    attempt: number;
    progress?: {
      status: string;
      error: string | null;
      nextAction: string | null;
      compensation: string[];
    };
  }[];
};
type Governance = {
  owner: string | null;
  revision: number;
  state: string;
  tenants: string[];
  deployments: { target: string; status: string }[];
  blockers: string[];
};
type Target = { key: string; environment: string; namespace: string; name: string };
export function Batch11Workspace({
  api,
  projectId,
  canWrite,
  admin,
}: {
  api: ReturnType<typeof consoleApi>;
  projectId: string;
  canWrite: boolean;
  admin: boolean;
}) {
  const base = '/projects/' + encodeURIComponent(projectId);
  const [governance, setGovernance] = useState<Governance>();
  const [apps, setApps] = useState<{ id: string; name: string }[]>([]);
  const [app, setApp] = useState('');
  const [wizard, setWizard] = useState<Wizard>();
  const [targets, setTargets] = useState<Target[]>([]);
  const [release, setRelease] = useState('');
  const [version, setVersion] = useState('');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [target, setTarget] = useState('');
  const [review, setReview] = useState<Review>();
  const [owner, setOwner] = useState('');
  const [request, setRequest] = useState('');
  const [operation, setOperation] = useState('');
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = base + '/applications/' + encodeURIComponent(app) + '/wizard';
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh() {
    setGovernance(await api<Governance>(base + '/governance'));
  }
  useEffect(() => {
    let active = true;
    void Promise.all([
      api<Governance>(base + '/governance'),
      api<{ items: { id: string; name: string }[] }>(base + '/applications'),
    ]).then(
      ([g, a]) => {
        if (active) {
          setGovernance(g);
          setApps(a.items);
        }
      },
      (e) => {
        if (active) setError(message(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, base]);
  useEffect(() => {
    let active = true;
    setWizard(undefined);
    setReview(undefined);
    setRelease('');
    setVersion('');
    setCandidates([]);
    setTarget('');
    setProgress(undefined);
    setOperation('');
    if (app)
      void Promise.all([api<Wizard>(path), api<Target[]>(path + '/targets')]).then(
        ([w, t]) => {
          if (active) {
            setWizard(w);
            setTargets(t);
            if (w.pin) {
              setRelease(w.pin.release);
              setVersion(w.pin.version);
              const v = w.pin.target;
              if (v) setTarget(JSON.stringify([v.project, v.environment, v.namespace, v.name]));
            }
          }
        },
        (e) => {
          if (active) setError(message(e));
        },
      );
    return () => {
      active = false;
    };
  }, [api, app, path]);
  return (
    <section className="panel">
      <h2>Application golden path and project governance</h2>
      {error && <p role="alert">{error}</p>}
      {governance && (
        <>
          <h3>Project lifecycle</h3>
          <p>
            State: {governance.state} · revision {governance.revision} · owner{' '}
            {governance.owner ?? 'Unassigned'}
          </p>
          <p>Tenant dependencies: {governance.tenants.join(', ') || 'None'}</p>
          <ul>
            {governance.deployments.map((d) => (
              <li key={d.target}>
                {d.target}: {d.status}
              </li>
            ))}
          </ul>
          <ul>
            {governance.blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          {canWrite && (
            <>
              <button
                disabled={busy || (governance.state === 'active' && governance.blockers.length > 0)}
                onClick={() => {
                  if (window.confirm('Change project lifecycle state?'))
                    void run(async () => {
                      await api(base + '/governance/transition', 'POST', {
                        revision: governance.revision,
                        action: governance.state === 'active' ? 'archive' : 'restore',
                      });
                      await refresh();
                    });
                }}
              >
                {governance.state === 'active' ? 'Archive project' : 'Restore project'}
              </button>
              <label className="field">
                New owner (existing project team owner)
                <input value={owner} onChange={(e) => setOwner(e.target.value)} />
              </label>
              <button
                disabled={busy || !owner}
                onClick={() =>
                  void run(async () => {
                    const v = await api<{ request: string | null }>(
                      base + '/governance/transfer',
                      'POST',
                      { revision: governance.revision, owner },
                    );
                    setRequest(v.request ?? '');
                    await refresh();
                  })
                }
              >
                Request ownership transfer / initialize
              </button>
              {admin && (
                <>
                  <label className="field">
                    Transfer request ID
                    <input value={request} onChange={(e) => setRequest(e.target.value)} />
                  </label>
                  <button
                    disabled={busy || !request}
                    onClick={() =>
                      void run(async () => {
                        await api(base + '/governance/approve', 'POST', { request });
                        await refresh();
                      })
                    }
                  >
                    Approve independently
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
      <h3>Resume application wizard</h3>
      <label className="field">
        Application
        <select value={app} onChange={(e) => setApp(e.target.value)}>
          <option value="">Choose application</option>
          {apps.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {wizard && (
        <>
          <p>Completed steps: {wizard.pin?.completed.join(', ') || 'None'}</p>
          <label className="field">
            Published reviewed release ID
            <input
              value={release}
              disabled={busy || Boolean(wizard.pin)}
              onChange={(e) => {
                setRelease(e.target.value);
                setVersion('');
                setCandidates([]);
                setReview(undefined);
              }}
            />
          </label>
          <button
            disabled={busy || !release}
            onClick={() =>
              void run(async () => {
                setReview(undefined);
                setCandidates([]);
                const rows = await api<Candidate[]>(
                  path + '/candidates?release=' + encodeURIComponent(release),
                );
                setCandidates(rows);
                if (!wizard.pin) setVersion(rows[0]?.version ?? '');
              })
            }
          >
            Load reviewed template candidates
          </button>
          <label className="field">
            Approved template version
            <select
              value={version}
              disabled={busy || Boolean(wizard.pin)}
              onChange={(e) => {
                setVersion(e.target.value);
                setReview(undefined);
              }}
            >
              <option value="">Select reviewed candidate</option>
              {wizard.pin && !candidates.some((c) => c.version === wizard.pin?.version) && (
                <option value={wizard.pin.version}>
                  {wizard.pin.version} (saved; recheck approval)
                </option>
              )}
              {candidates.map((c) => (
                <option key={c.version} value={c.version}>
                  {c.template} {c.version}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={
              busy || !release || !version || !candidates.some((c) => c.version === version)
            }
            onClick={() =>
              void run(async () =>
                setReview(await api<Review>(path + '/review', 'POST', { release, version })),
              )
            }
          >
            Review exact artifact
          </button>
          {review && (
            <>
              <p>
                {review.fileCount} files · SHA-256 {review.digest}
              </p>
              <p>
                Template review SHA-256: <code>{review.reviewSha256}</code>
              </p>
              <ul>
                {review.packages.map((p) => (
                  <li key={p.name}>
                    {p.name} {p.version ?? 'missing'} {p.reason ?? 'compatible'}
                  </li>
                ))}
              </ul>
              <pre>{review.commands.join('\n')}</pre>
            </>
          )}
          <label className="field">
            Host deployment target
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Select configured target</option>
              {targets.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.environment}/{t.namespace}/{t.name}
                </option>
              ))}
            </select>
          </label>
          {canWrite && (
            <button
              disabled={busy || !review || review.packages.some((p) => p.reason !== null)}
              onClick={() =>
                void run(async () => {
                  if (!review) return;
                  setWizard(
                    await api<Wizard>(path, 'POST', {
                      revision: wizard.revision,
                      release: review.release,
                      version: review.version,
                      digest: review.digest,
                      reviewSha256: review.reviewSha256,
                      packages: review.packages.map((p) => p.name),
                      target: target || null,
                    }),
                  );
                })
              }
            >
              {target ? 'Save completed wizard state' : 'Save reviewed draft'}
            </button>
          )}
        </>
      )}
      <h3>Operation progress</h3>
      <label className="field">
        Operation ID
        <input
          value={operation}
          onChange={(e) => {
            setOperation(e.target.value);
            setProgress(undefined);
          }}
        />
      </label>
      <button
        disabled={busy || !operation}
        onClick={() =>
          void run(async () =>
            setProgress(
              await api<Progress>(
                base + '/application-operations/' + encodeURIComponent(operation),
              ),
            ),
          )
        }
      >
        Load / refresh timeline
      </button>
      {progress && (
        <ol>
          {progress.steps.map((s) => (
            <li key={s.stage}>
              <strong>
                {s.stage}: {s.progress?.status ?? s.state}
              </strong>{' '}
              (attempt {s.attempt})
              {s.progress?.error && (
                <p>
                  {s.progress.error} — {s.progress.nextAction}
                </p>
              )}
              {s.progress?.compensation.map((c, i) => (
                <p key={i}>{c}</p>
              ))}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
