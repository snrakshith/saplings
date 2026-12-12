import { useState } from 'react';
import { IntegrationToolsWorkspace } from '../developer/IntegrationToolsWorkspace.js';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, ProjectSummary } from '../../../contracts.js';
import { download, message, type consoleApi } from '../../api.js';

type Entry = {
  id: string;
  category: string;
  status: string;
  liveVerified: boolean;
  scope: string;
  version?: string;
  requiredBindings?: string[];
  capabilityIds?: string[];
};
type Draft = {
  revision: number;
  digest: string;
  author: string;
  config: { version: string; runtime: string; bindings: Record<string, string> };
};
type Observation = {
  sequence: number;
  revision: number;
  status: string;
  mode: 'fixture' | 'live';
  at: number;
  durationMs: number;
  requestId: string;
};
type Detail = {
  definition: Entry;
  latest: number;
  active: number | null;
  state: string;
  health: string;
  observation: Observation | null;
  draft: Draft | null;
  routing?: {
    correlationId: string;
    attempts: number;
    secondary: string | null;
    secondaryObservation: Observation | null;
  };
};
type Resilience = {
  active: number | null;
  policy: {
    version: number;
    retries: number;
    backoffMs: number;
    failureThreshold: number;
    cooldownMs: number;
    secondary: string | null;
    secondaryRevision: number | null;
  };
  circuit: string;
  metrics: { samples: number; failures: number; errorRate: number; averageMs: number | null };
  quota: { limit: number; remaining: number; retryAfterMs: number } | null;
};
type History = { items: Observation[]; next: number | null };

export function AdapterGovernanceWorkspace({
  api,
  operator,
  projectId,
  initialTenant,
  initialEnvironment,
  fixedScope = false,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
  initialTenant?: ProjectSummary['tenants'][number];
  initialEnvironment?: string;
  fixedScope?: boolean;
}) {
  const allowed = ['development', 'staging', 'production', 'test'].filter(
    (e) => operator.role === 'admin' || !operator.environments || operator.environments.includes(e),
  );
  const [tenants, setTenants] = useState<ProjectSummary['tenants']>(
    initialTenant ? [initialTenant] : [],
  );
  const [tenant, setTenant] = useState(initialTenant?.id ?? '');
  const [environment, setEnvironment] = useState(
    initialEnvironment && allowed.includes(initialEnvironment)
      ? initialEnvironment
      : (allowed[0] ?? ''),
  );
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [verification, setVerification] = useState('all');
  const [implementation, setImplementation] = useState('implemented');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [detail, setDetail] = useState<Detail>();
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [runtimeToken, setRuntimeToken] = useState('');
  const [inventory, setInventory] = useState<{
    items: { id: string; name: string; provider: string | null }[];
    next?: string;
    providerBindings?: {
      provider: string;
      adapter: string;
      compatibleAdapters: string[];
      dependencies: string[];
    }[];
  }>();
  const [impact, setImpact] = useState<unknown>();
  const [preflight, setPreflight] = useState<unknown>();
  const [target, setTarget] = useState('');
  const [rollbackTarget, setRollbackTarget] = useState('');
  const [preview, setPreview] = useState<unknown>();
  const [history, setHistory] = useState<History>();
  const [resilience, setResilience] = useState<Resilience>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const base =
    '/projects/' +
    encodeURIComponent(projectId) +
    '/tenants/' +
    encodeURIComponent(tenant) +
    '/environments/' +
    environment +
    '/adapters';
  const runtimeBase =
    '/projects/' +
    encodeURIComponent(projectId) +
    '/tenants/' +
    encodeURIComponent(tenant) +
    '/services/operations/';
  const endpoint = detail ? base + '/' + encodeURIComponent(detail.definition.id) : '';
  const edit = ['admin', 'editor'].includes(operator.role),
    review = ['admin', 'operator'].includes(operator.role);
  function reset() {
    setRuntimeToken('');
    setInventory(undefined);
    setImpact(undefined);
    setPreflight(undefined);
    setEntries([]);
    setDetail(undefined);
    setHistory(undefined);
    setBindings({});
    setPreview(undefined);
    setTarget('');
    setRollbackTarget('');
    setResilience(undefined);
  }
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
  function applyDetail(value: Detail) {
    setImpact(undefined);
    setPreflight(undefined);
    setDetail(value);
    setBindings({ ...value.draft?.config.bindings });
    setHistory(undefined);
    setPreview(undefined);
    setTarget('');
    setRollbackTarget('');
    setResilience(undefined);
  }
  async function read(id: string) {
    applyDetail(await api<Detail>(base + '/' + encodeURIComponent(id)));
  }
  async function search() {
    setDetail(undefined);
    setHistory(undefined);
    setBindings({});
    setPreview(undefined);
    setImpact(undefined);
    setPreflight(undefined);
    setResilience(undefined);
    const q = new URLSearchParams({ query, category, verification, implementation });
    setEntries(await api<Entry[]>(base + '?' + q));
  }
  if (
    !allowed.length ||
    (fixedScope && (!initialEnvironment || !allowed.includes(initialEnvironment)))
  )
    return (
      <section className="panel">
        <h2>Managed adapters</h2>
        <p>No authorized environments.</p>
      </section>
    );
  return (
    <section className="panel" aria-label="Managed adapters">
      <h2>Managed adapters</h2>
      <p>
        Versioned host-binding metadata for the selected tenant. Approval does not deploy a
        provider. Fixture observations never establish live connectivity.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={busy}>
        <legend>{fixedScope ? 'Adapter filters' : 'Tenant and environment'}</legend>
        {fixedScope ? (
          <p className="scope-banner">
            {initialTenant?.name} · {environment}
          </p>
        ) : (
          <>
            <Button
              type="button"
              onClick={() =>
                void run(async () => {
                  const projects = await api<ProjectSummary[]>('/projects');
                  const next = projects.find((p) => p.id === projectId)?.tenants ?? [];
                  setTenants(next);
                  setTenant(next.some((item) => item.id === tenant) ? tenant : (next[0]?.id ?? ''));
                  reset();
                })
              }
            >
              Load project tenants
            </Button>
            <label className="field">
              Tenant
              <select
                value={tenant}
                onChange={(e) => {
                  setTenant(e.target.value);
                  reset();
                }}
              >
                <option value="">Select tenant</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Environment
              <select
                value={environment}
                onChange={(e) => {
                  setEnvironment(e.target.value);
                  reset();
                }}
              >
                {allowed.map((e) => (
                  <option key={e}>{e}</option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          Search adapters
          <input maxLength={80} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="field">
          Category
          <input
            maxLength={80}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g. notifications"
          />
        </label>
        <label className="field">
          Implementation
          <select value={implementation} onChange={(e) => setImplementation(e.target.value)}>
            <option value="implemented">Implemented</option>
            <option value="planned">Planned</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="field">
          Catalog verification
          <select value={verification} onChange={(e) => setVerification(e.target.value)}>
            <option value="all">All</option>
            <option value="verified">Verified</option>
            <option value="unverified">Unverified</option>
          </select>
        </label>
        <Button type="button" disabled={!tenant} onClick={() => void run(search)}>
          Find adapters
        </Button>
      </fieldset>
      {tenant && (
        <fieldset disabled={busy}>
          <legend>Canonical application integration inventory</legend>
          <p>
            Use a separate scoped application operator credential. It is kept in memory and cleared
            when scope changes.
          </p>
          <label className="field">
            Application operator token
            <input
              type="password"
              autoComplete="off"
              value={runtimeToken}
              onChange={(e) => {
                setRuntimeToken(e.target.value);
                setInventory(undefined);
                setImpact(undefined);
              }}
            />
          </label>
          <Button
            type="button"
            disabled={!runtimeToken}
            onClick={() =>
              void run(async () => {
                setInventory(
                  await api(
                    runtimeBase + 'integration-inventory',
                    'GET',
                    undefined,
                    runtimeToken,
                    environment,
                  ),
                );
              })
            }
          >
            Load canonical integrations
          </Button>
          {inventory && (
            <>
              <table>
                <caption>SDK integration metadata and host adapter bindings</caption>
                <thead>
                  <tr>
                    <th>Integration</th>
                    <th>Provider</th>
                    <th>Registered adapter</th>
                    <th>Setup</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.items.map((item) => {
                    const binding = inventory.providerBindings?.find(
                      (b) => b.provider === item.provider,
                    );
                    return (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>{item.provider ?? 'Unlinked'}</td>
                        <td>{binding?.adapter ?? 'Unmapped'}</td>
                        <td>
                          <Button
                            type="button"
                            disabled={!binding}
                            onClick={() => void run(() => read(binding!.adapter))}
                          >
                            Configure adapter
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {inventory.next && (
                <Button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      setInventory(
                        await api(
                          runtimeBase +
                            'integration-inventory?before=' +
                            encodeURIComponent(inventory.next!),
                          'GET',
                          undefined,
                          runtimeToken,
                          environment,
                        ),
                      );
                    })
                  }
                >
                  Next integration page
                </Button>
              )}
            </>
          )}
        </fieldset>
      )}
      {entries.length > 0 && (
        <ul className="rows">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>{entry.id}</strong> · {entry.category} · {entry.status} ·{' '}
                {entry.version ?? 'not registered'} ·{' '}
                {entry.liveVerified ? 'catalog verified' : 'live unverified'}
                <p>{entry.scope}</p>
              </div>
              <Button
                disabled={busy || entry.status !== 'implemented'}
                type="button"
                onClick={() => void run(() => read(entry.id))}
              >
                Manage
              </Button>
            </li>
          ))}
        </ul>
      )}
      {detail && (
        <fieldset disabled={busy}>
          <legend>{detail.definition.id} configuration</legend>
          <p role="status">
            {detail.state} · health {detail.health} ·{' '}
            {detail.observation?.mode ?? 'no probe evidence'}
          </p>
          {detail.routing && (
            <p>
              Correlation <code>{detail.routing.correlationId}</code> · {detail.routing.attempts}{' '}
              primary attempts
              {detail.routing.secondary &&
                ' · secondary ' +
                  detail.routing.secondary +
                  ' · ' +
                  detail.routing.secondaryObservation?.status}
            </p>
          )}
          <p>
            Latest revision {detail.latest} · approved revision {detail.active ?? 'none'}
          </p>
          <p>
            Installed version {detail.definition.version} ·{' '}
            {detail.definition.capabilityIds?.join(', ')}
          </p>
          <p>
            Only binding references (env:VARIABLE or host:binding). Never enter credential values.
          </p>
          {detail.definition.requiredBindings?.map((field) => (
            <label className="field" key={field}>
              {field}
              <input
                maxLength={85}
                readOnly={!edit}
                value={bindings[field] ?? ''}
                onChange={(e) =>
                  setBindings((current) => ({ ...current, [field]: e.target.value }))
                }
              />
            </label>
          ))}
          {edit && (
            <Button
              type="button"
              onClick={() =>
                void run(async () => {
                  await api(endpoint + '/draft', 'POST', {
                    expected: detail.latest,
                    config: { version: detail.definition.version, runtime: 'node', bindings },
                  });
                  await read(detail.definition.id);
                  setNotice('Draft saved; independent approval required.');
                })
              }
            >
              Save draft
            </Button>
          )}
          {detail.draft && (edit || review) && (
            <>
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    setPreflight(
                      await api(endpoint + '/preflight', 'POST', {
                        revision: detail.draft!.revision,
                        digest: detail.draft!.digest,
                      }),
                    );
                  })
                }
              >
                Validate host bindings
              </Button>
              {preflight !== undefined && <pre>{JSON.stringify(preflight, null, 2)}</pre>}
            </>
          )}
          {detail.draft && (
            <>
              <p>
                Stored draft author {detail.draft.author} · digest {detail.draft.digest}
              </p>
              <pre>{JSON.stringify(detail.draft.config, null, 2)}</pre>
            </>
          )}
          {review &&
            detail.draft &&
            detail.active !== detail.latest &&
            detail.draft.author !== operator.id && (
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    applyDetail(
                      await api<Detail>(endpoint + '/approve', 'POST', {
                        revision: detail.latest,
                        digest: detail.draft!.digest,
                      }),
                    );
                    setNotice('Configuration approved, not deployed.');
                  })
                }
              >
                Approve stored revision
              </Button>
            )}
          {review && detail.active !== null && (
            <>
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    applyDetail(
                      await api<Detail>(endpoint + '/probe', 'POST', { revision: detail.active }),
                    );
                  })
                }
              >
                Run host probe
              </Button>
              <Button
                type="button"
                variant="outlined"
                onClick={() => {
                  if (window.confirm('Revoke the approved configuration?'))
                    void run(async () => {
                      applyDetail(
                        await api<Detail>(endpoint + '/deactivate', 'POST', {
                          revision: detail.latest,
                          active: detail.active,
                        }),
                      );
                    });
                }}
              >
                Revoke configuration
              </Button>
            </>
          )}
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                setResilience(await api<Resilience>(endpoint + '/resilience'));
              })
            }
          >
            Load resilience policy and metrics
          </Button>
          {resilience && (
            <fieldset disabled={busy || !review || resilience.active === null}>
              <legend>Read-only probe resilience</legend>
              <p>
                Circuit: {resilience.circuit} · {resilience.metrics.samples} observations in the
                last hour · {resilience.metrics.failures} errors · mean latency{' '}
                {resilience.metrics.averageMs ?? 'unknown'} ms
              </p>
              <p>
                {resilience.quota
                  ? 'Quota ' +
                    resilience.quota.remaining +
                    '/' +
                    resilience.quota.limit +
                    ' · retry after ' +
                    resilience.quota.retryAfterMs +
                    ' ms'
                  : 'No provider quota reported'}
              </p>
              {(['retries', 'backoffMs', 'failureThreshold', 'cooldownMs'] as const).map((key) => (
                <label className="field" key={key}>
                  {key}
                  <input
                    type="number"
                    value={resilience.policy[key]}
                    onChange={(e) =>
                      setResilience({
                        ...resilience,
                        policy: { ...resilience.policy, [key]: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              ))}
              <label className="field">
                Secondary adapter (same category, active revision)
                <input
                  maxLength={80}
                  value={resilience.policy.secondary ?? ''}
                  onChange={(e) =>
                    setResilience({
                      ...resilience,
                      policy: { ...resilience.policy, secondary: e.target.value || null },
                    })
                  }
                />
              </label>
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    const { version, retries, backoffMs, failureThreshold, cooldownMs, secondary } =
                      resilience.policy;
                    setResilience(
                      await api<Resilience>(endpoint + '/resilience', 'POST', {
                        revision: resilience.active,
                        expected: version,
                        retries,
                        backoffMs,
                        failureThreshold,
                        cooldownMs,
                        secondary,
                      }),
                    );
                    setNotice('Probe resilience policy saved.');
                  })
                }
              >
                Save resilience policy
              </Button>
            </fieldset>
          )}
          <label className="field">
            Replacement adapter ID
            <input
              value={target}
              maxLength={80}
              onChange={(e) => {
                setTarget(e.target.value);
                setPreview(undefined);
                setImpact(undefined);
              }}
            />
          </label>
          <Button
            type="button"
            disabled={!target}
            onClick={() =>
              void run(async () => {
                setImpact(undefined);
                setPreview(
                  await api(endpoint + '/replacement?target=' + encodeURIComponent(target)),
                );
                if (runtimeToken) {
                  setImpact(
                    await api(
                      runtimeBase +
                        'integration-impact?' +
                        new URLSearchParams({ adapter: detail.definition.id, replacement: target }),
                      'GET',
                      undefined,
                      runtimeToken,
                      environment,
                    ),
                  );
                }
              })
            }
          >
            Preview replacement
          </Button>
          {preview !== undefined && (
            <>
              <p>
                Catalog preview only. Connect the scoped application operator for canonical
                integration impact. No provider is changed.
              </p>
              <pre>{JSON.stringify(preview, null, 2)}</pre>
            </>
          )}
          {impact !== undefined && (
            <>
              <h4>Canonical application replacement impact</h4>
              <pre>{JSON.stringify(impact, null, 2)}</pre>
            </>
          )}
          {edit && (
            <>
              <label className="field">
                Previously approved revision
                <input
                  type="number"
                  min={1}
                  max={detail.latest - 1}
                  value={rollbackTarget}
                  onChange={(e) => setRollbackTarget(e.target.value)}
                />
              </label>
              <Button
                type="button"
                disabled={
                  !/^[1-9]\d*$/.test(rollbackTarget) || Number(rollbackTarget) >= detail.latest
                }
                onClick={() =>
                  void run(async () => {
                    await api(endpoint + '/rollback', 'POST', {
                      expected: detail.latest,
                      target: Number(rollbackTarget),
                    });
                    await read(detail.definition.id);
                    setNotice('Rollback draft saved; independent approval required.');
                  })
                }
              >
                Prepare rollback draft
              </Button>
            </>
          )}
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                setHistory(await api<History>(endpoint + '/history'));
              })
            }
          >
            Load diagnostics
          </Button>
          <Button
            type="button"
            onClick={() =>
              void run(async () => {
                download('adapter-audit-page.json', await api(endpoint + '/audit'));
              })
            }
          >
            Export latest audit page
          </Button>
        </fieldset>
      )}
      {tenant && (
        <IntegrationToolsWorkspace
          key={base}
          api={api}
          operator={operator}
          endpoint={base.replace(/\/adapters$/, '/integration-tools')}
        />
      )}
      {history && (
        <>
          <table>
            <caption>Diagnostic observations (up to 50 per page)</caption>
            <thead>
              <tr>
                <th>Revision</th>
                <th>Outcome</th>
                <th>Observed UTC</th>
                <th>Duration</th>
                <th>Request ID</th>
              </tr>
            </thead>
            <tbody>
              {history.items.map((row) => (
                <tr key={row.sequence}>
                  <td>{row.revision}</td>
                  <td>
                    {row.status} · {row.mode}
                  </td>
                  <td>{new Date(row.at).toISOString()}</td>
                  <td>{row.durationMs} ms</td>
                  <td>{row.requestId}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {history.next && (
            <Button
              disabled={busy}
              type="button"
              onClick={() =>
                void run(async () => {
                  setHistory(await api<History>(endpoint + '/history?before=' + history.next));
                })
              }
            >
              Older diagnostics
            </Button>
          )}
        </>
      )}
    </section>
  );
}
