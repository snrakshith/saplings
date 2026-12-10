import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import {
  checkRange,
  checkPackageRange,
  checkPackageManager,
  capabilityProjection,
} from '../../../../template-governance/compatibility-matrix.mjs';
import type { ReviewEvidence } from '../../../../template-governance/review-evidence.mjs';
import type { Template, Plan, Version } from '../../../../template-governance/core.mjs';
import type {
  schemaForTemplate,
  documentation,
  compatibility,
  dependencyGraph,
  migrationGuidance,
} from '../../../../template-governance/core.mjs';

type Api = ReturnType<typeof consoleApi>;
type Item = Template & { schema: ReturnType<typeof schemaForTemplate> };
type Meta = Omit<Version, 'plan'>;
type Preview = {
  plan: Plan;
  digest: string;
  docs: ReturnType<typeof documentation>;
  compatibility: ReturnType<typeof compatibility>;
  graph: ReturnType<typeof dependencyGraph>;
  evidence: ReviewEvidence;
  legacyEvidence?: boolean;
};
type Archive = {
  filename: string;
  base64: string;
  sha256: string;
  manifest: { planSha256: string };
};
async function planDigest(plan: Plan) {
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(plan)));
  return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function saveArchive(api: Api, path: string, body: unknown, expectedDigest: string) {
  const result = await api<Archive>(path, 'POST', body);
  const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
  const sum = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
  if (hex !== result.sha256 || result.manifest.planSha256 !== expectedDigest)
    throw new Error('Archive integrity check failed.');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-tar' }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = result.filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
export function Batch9SourceDownload({
  api,
  plan,
  reviewedDigest,
}: {
  api: Api;
  plan: Plan;
  reviewedDigest?: string;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const expectedDigest = await planDigest(plan);
            if (reviewedDigest && expectedDigest !== reviewedDigest)
              throw Error('Displayed plan does not match reviewed digest.');
            await saveArchive(api, '/batch-9/source', { plan, expectedDigest }, expectedDigest);
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Download exact preview source (.tar)
      </Button>
      <FormError error={error} />
    </>
  );
}

export function Batch9Workspace({ api, admin }: { api: Api; admin: boolean }) {
  const [templates, setTemplates] = useState<Item[]>([]),
    [versions, setVersions] = useState<Meta[]>([]);
  const [query, setQuery] = useState(''),
    [tag, setTag] = useState(''),
    [id, setId] = useState('');
  const [name, setName] = useState('my-application'),
    [refs, setRefs] = useState<string[]>([]),
    [foundation, setFoundation] = useState('');
  const [preview, setPreview] = useState<Preview>(),
    [selectedVersion, setSelectedVersion] = useState<Meta>();
  const [release, setRelease] = useState('1.0.0'),
    [guidance, setGuidance] = useState(''),
    [target, setTarget] = useState('');
  const [migration, setMigration] = useState<ReturnType<typeof migrationGuidance>>(),
    [counts, setCounts] = useState<unknown>();
  const [goldenOnly, setGoldenOnly] = useState(false);
  const [nodeVersion, setNodeVersion] = useState(''),
    [pnpmVersion, setPnpmVersion] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const template = templates.find((t) => t.id === id);
  const path = (v: Meta) =>
    '/batch-9/versions/' + encodeURIComponent(v.id) + '/' + encodeURIComponent(v.version);
  const clear = () => {
    setPreview(undefined);
    setSelectedVersion(undefined);
    setMigration(undefined);
  };
  const reload = async () => {
    setVersions(
      await api<Meta[]>('/batch-9/versions' + (goldenOnly ? '?purpose=golden-path' : '')),
    );
    if (admin) setCounts(await api('/batch-9/usage'));
  };
  useEffect(() => {
    let active = true;
    void Promise.all([api<Item[]>('/batch-9/templates'), api<Meta[]>('/batch-9/versions')]).then(
      ([t, v]) => {
        if (active) {
          setTemplates(t);
          setVersions(v);
        }
      },
      (e) => {
        if (active) setError(message(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api]);
  const action = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const parameters = () => ({
    name,
    ...(template?.category ? (foundation ? { foundation } : {}) : { references: refs }),
  });
  const tags = [...new Set(templates.flatMap((t) => t.tags))].sort();
  const matches = templates.filter(
    (t) =>
      query
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((w) => [t.id, t.description, ...t.tags].join(' ').toLowerCase().includes(w)) &&
      (!tag || t.tags.includes(tag)),
  );
  return (
    <section className="panel">
      <h2>Golden-path template registry</h2>
      <FormError error={error} />
      <label className="field">
        Search templates
        <input value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label className="field">
        Tag
        <select value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">All</option>
          {tags.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <p role="status">{matches.length} matching templates</p>
      <label className="field">
        Template
        <select
          disabled={busy}
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setRefs([]);
            setFoundation('');
            clear();
          }}
        >
          <option value="">Select</option>
          {matches.map((t) => (
            <option key={t.id} value={t.id}>
              {t.id}
            </option>
          ))}
        </select>
      </label>
      {template && (
        <>
          <p>{template.description}</p>
          {template.requiredPackages && (
            <>
              <h3>Required profile packages</h3>
              <ul>
                {template.requiredPackages.map((p) => (
                  <li key={p.name}>
                    {p.name} · {p.version}
                  </li>
                ))}
              </ul>
            </>
          )}
          {template.category && (
            <p>
              Foundation determines the required packages; review the generated manifest
              compatibility table before registration.
            </p>
          )}
          <label className="field">
            Application name
            <input
              disabled={busy}
              required
              pattern={template.schema.name?.pattern}
              maxLength={template.schema.name?.maxLength}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clear();
              }}
            />
          </label>
          {template.schema.foundation && (
            <label className="field">
              Foundation
              <select
                disabled={busy}
                value={foundation}
                onChange={(e) => {
                  setFoundation(e.target.value);
                  clear();
                }}
              >
                <option value="">Default</option>
                {template.schema.foundation.options?.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          )}
          {template.schema.references && (
            <fieldset disabled={busy}>
              <legend>Optional reference capabilities</legend>
              {template.schema.references.options?.map((r) => (
                <label key={r}>
                  <input
                    type="checkbox"
                    checked={refs.includes(r)}
                    onChange={(e) => {
                      setRefs((old) =>
                        e.target.checked ? [...old, r] : old.filter((x) => x !== r),
                      );
                      clear();
                    }}
                  />
                  {r}{' '}
                </label>
              ))}
            </fieldset>
          )}
          <Button
            type="button"
            disabled={busy || !name}
            onClick={() =>
              void action(async () => {
                clear();
                setPreview(
                  await api<Preview>('/batch-9/preview', 'POST', { id, parameters: parameters() }),
                );
              })
            }
          >
            Generate template preview
          </Button>
        </>
      )}
      {preview && (
        <>
          <p>
            Source digest: <code>{preview.digest}</code>
          </p>
          <p>
            Source checkout: <code>{preview.evidence.sourceCommit ?? 'Unknown'}</code> · review
            SHA-256: <code>{preview.evidence.reviewSha256}</code>
            {preview.legacyEvidence
              ? ' · Legacy snapshot: compatibility is current-catalog evidence, not original review.'
              : ''}
          </p>
          <h3>Declared Node / pnpm requirements</h3>
          <p>
            Evaluate exact stable runtime versions against manifest declarations. A match is not a
            successful build; unsupported syntax requires review.
          </p>
          <label className="field">
            Target Node version
            <input
              placeholder="22.16.0"
              value={nodeVersion}
              onChange={(e) => setNodeVersion(e.target.value)}
            />
          </label>
          <label className="field">
            Target pnpm version
            <input
              placeholder="10.0.0"
              value={pnpmVersion}
              onChange={(e) => setPnpmVersion(e.target.value)}
            />
          </label>
          <table>
            <thead>
              <tr>
                <th>Manifest</th>
                <th>Node</th>
                <th>pnpm</th>
                <th>Package manager</th>
                <th>Node check</th>
                <th>pnpm engine check</th>
                <th>Manager check</th>
              </tr>
            </thead>
            <tbody>
              {preview.evidence.runtime.map((r) => (
                <tr key={r.path}>
                  <td>{r.path}</td>
                  <td>{r.node ?? 'Not declared'}</td>
                  <td>{r.pnpm ?? 'Not declared'}</td>
                  <td>{r.packageManager ?? 'Not declared'}</td>
                  <td>{checkRange(r.node, nodeVersion)}</td>
                  <td>{checkRange(r.pnpm, pnpmVersion)}</td>
                  <td>{checkPackageManager(r.packageManager, pnpmVersion)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {preview.plan.files.length} files. Generated content is untrusted data; commands are not
            executed.
          </p>
          {selectedVersion ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  await saveArchive(
                    api,
                    path(selectedVersion) + '/source',
                    {},
                    selectedVersion.digest,
                  );
                  await reload();
                })
              }
            >
              Download registered version source
            </Button>
          ) : (
            <Batch9SourceDownload
              api={api}
              reviewedDigest={preview.digest}
              plan={{
                files: preview.plan.files,
                commands: preview.plan.commands,
                notes: preview.plan.notes,
              }}
            />
          )}
          <h3>Documentation preview</h3>
          {preview.docs.map((d) => (
            <details key={d.path}>
              <summary>
                {d.path}
                {d.truncated ? ' (truncated)' : ''}
              </summary>
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{d.content}</pre>
            </details>
          ))}
          <h3>Generated capability requirements</h3>
          <p>
            Based on the exact displayed manifests for the selected profile, foundation and
            references. Optional references are selected above; package optionality is distinct from
            reference selection.
          </p>
          <table>
            <thead>
              <tr>
                <th>Package</th>
                <th>Requirement</th>
                <th>Manifest declarations</th>
              </tr>
            </thead>
            <tbody>
              {capabilityProjection(preview.plan).map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>{p.kind}</td>
                  <td>
                    {p.requirements.map((r, i) => (
                      <div key={r.path + '-' + i}>
                        {r.path}: {r.kind} ({r.range})
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Package compatibility (recorded evidence and range evaluation)</h3>
          <table>
            <thead>
              <tr>
                <th>Package</th>
                <th>Required</th>
                <th>Catalog version</th>
                <th>Recorded status</th>
                <th>Range evaluation</th>
              </tr>
            </thead>
            <tbody>
              {preview.compatibility.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>{p.ranges.join(', ')}</td>
                  <td>{p.installed ?? 'Missing'}</td>
                  <td>{p.status}</td>
                  <td>
                    {p.installed
                      ? p.ranges.map((r) => (
                          <div key={r}>
                            {r}: {checkPackageRange(r, p.installed!)}
                          </div>
                        ))
                      : 'missing'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Package dependency graph</h3>
          <p>
            {preview.graph.nodes.length} nodes / {preview.graph.edges.length} edges
          </p>
          <ul>
            {preview.graph.nodes.map((n) => (
              <li key={n.name}>
                {n.name} ({n.version ?? 'missing'})
              </li>
            ))}
          </ul>
          <ul>
            {preview.graph.edges.map((e) => (
              <li key={e.from + '→' + e.to}>
                {e.from} → {e.to} ({e.range})
              </li>
            ))}
          </ul>
          {admin && !selectedVersion && (
            <>
              <label className="field">
                Register reviewed version
                <input value={release} onChange={(e) => setRelease(e.target.value)} />
              </label>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    await api('/batch-9/versions', 'POST', {
                      id,
                      version: release,
                      parameters: parameters(),
                      expectedDigest: preview.digest,
                      expectedReviewSha256: preview.evidence.reviewSha256,
                    });
                    await reload();
                  })
                }
              >
                Register draft
              </Button>
            </>
          )}
        </>
      )}
      <h3>Registered template versions</h3>
      <label>
        <input
          type="checkbox"
          disabled={busy}
          checked={goldenOnly}
          onChange={(e) => {
            const checked = e.target.checked;
            setGoldenOnly(checked);
            clear();
            void action(async () =>
              setVersions(
                await api<Meta[]>('/batch-9/versions' + (checked ? '?purpose=golden-path' : '')),
              ),
            );
          }}
        />
        Show only reviewed golden-path candidates
      </label>
      <Button type="button" disabled={busy} onClick={() => void action(reload)}>
        Refresh versions and usage
      </Button>
      {versions.map((v) => (
        <div className="panel" key={v.id + '/' + v.version}>
          <strong>
            {v.id} {v.version}
          </strong>{' '}
          · {v.state}
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void action(async () => {
                clear();
                setPreview(await api<Preview>(path(v)));
                setSelectedVersion(v);
              })
            }
          >
            Preview snapshot
          </Button>
          {v.guidance && (
            <p role="status">
              Deprecated guidance: {v.guidance}
              {v.successor && ' · replacement ' + v.successor}
            </p>
          )}
          {!v.evidence?.sourceCommit && (
            <p>
              Original source commit unavailable; excluded from reviewed golden-path candidates.
            </p>
          )}
          {admin && v.state === 'draft' && (
            <Button
              type="button"
              disabled={
                busy ||
                !v.evidence?.sourceCommit ||
                selectedVersion?.id !== v.id ||
                selectedVersion?.version !== v.version ||
                selectedVersion.revision !== v.revision
              }
              onClick={() =>
                void action(async () => {
                  await api(path(v) + '/lifecycle', 'POST', {
                    action: 'approve',
                    revision: v.revision,
                    details: { reviewSha256: v.evidence?.reviewSha256 },
                  });
                  await reload();
                })
              }
            >
              Approve
            </Button>
          )}
          {admin && v.state === 'approved' && (
            <>
              <label className="field">
                Deprecation guidance
                <input value={guidance} onChange={(e) => setGuidance(e.target.value)} />
              </label>
              <label className="field">
                Successor version (optional)
                <input value={target} onChange={(e) => setTarget(e.target.value)} />
              </label>
              <Button
                type="button"
                disabled={busy || !guidance.trim()}
                onClick={() =>
                  void action(async () => {
                    await api(path(v) + '/lifecycle', 'POST', {
                      action: 'deprecate',
                      revision: v.revision,
                      details: { guidance, ...(target ? { successor: target } : {}) },
                    });
                    await reload();
                  })
                }
              >
                Deprecate
              </Button>
            </>
          )}
          {admin && v.state === 'deprecated' && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  await api(path(v) + '/lifecycle', 'POST', {
                    action: 'retire',
                    revision: v.revision,
                  });
                  await reload();
                })
              }
            >
              Retire
            </Button>
          )}
          {v.successor && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  setMigration(
                    await api<ReturnType<typeof migrationGuidance>>(
                      path(v) + '/migration/' + encodeURIComponent(v.successor!),
                    ),
                  );
                })
              }
            >
              Compare migration
            </Button>
          )}
        </div>
      ))}
      {migration && (
        <>
          <h3>Migration guidance</h3>
          <p>{migration.guidance}</p>
          <pre style={{ whiteSpace: 'pre-wrap' }}>
            {JSON.stringify({ packages: migration.packages, files: migration.files }, null, 2)}
          </pre>
        </>
      )}
      {admin && counts !== undefined && (
        <>
          <h3>Version usage counters</h3>
          <pre>{JSON.stringify(counts, null, 2)}</pre>
        </>
      )}
    </section>
  );
}
