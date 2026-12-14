import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';
import { journeyLink, readJourneyLink } from '../golden-path-links.js';

type Api = ReturnType<typeof consoleApi>;
type App = {
  id: string;
  name: string;
  team: string;
  description: string;
  tags: string[];
  tenant: string | null;
  release: string | null;
  revision: number;
  state: string;
};
type Step = {
  stage: string;
  state: string;
  attempt: number;
  evidence: string | null;
  recovery: string | null;
};
type Operation = { id: string; state: string; steps: Step[] };
type Journey = {
  app: App;
  environment: string | null;
  operation: Operation | null;
  health: { status: string; observedAt: number | null; mode?: string; reason?: string };
  metrics: { stage: string; attempt: number; outcome: string; durationMs: number }[];
  release: {
    id: string;
    name: string;
    version: string;
    profile: string;
    status: string;
    digest: string;
  } | null;
  handoff: {
    commands: string[];
    dependencies: { name: string; kind: string; range: string; manifests: string[] }[];
    readmes: string[];
  } | null;
};
type Page = { items: App[]; next: string | null };
type Release = { id: string; name: string; owner: string; version: string; status: string };
const envs = ['development', 'staging', 'production'];

export function GoldenPathWorkspace({
  api,
  operator,
  projectId,
}: {
  api: Api;
  operator: ConsoleSession;
  projectId: string;
}) {
  const base = '/projects/' + encodeURIComponent(projectId),
    apps = base + '/applications';
  const [page, setPage] = useState<Page>(),
    [releasePage, setReleasePage] = useState<{ items: Release[]; next: string | null }>();
  const [id, setId] = useState(''),
    [name, setName] = useState(''),
    [team, setTeam] = useState(''),
    [tenant, setTenant] = useState(''),
    [release, setRelease] = useState('');
  const allowed = envs.filter(
    (e) => operator.role === 'admin' || !operator.environments || operator.environments.includes(e),
  );
  const [environment, setEnvironment] = useState(allowed[0] ?? '');
  const [retryApp, setRetryApp] = useState('');
  const [journey, setJourney] = useState<Journey>(),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [link, setLink] = useState(() => readJourneyLink(location.hash)),
    [environmentDetail, setEnvironmentDetail] = useState<unknown>(),
    [healthClock, setHealthClock] = useState(Date.now());
  const heading = useRef<HTMLHeadingElement>(null),
    detail = useRef<HTMLHeadingElement>(null);
  const requestKeys = useRef(new Map<string, string>());
  const selected = journey?.app;
  const canEdit = ['admin', 'editor'].includes(operator.role);
  const mounted = useRef(true),
    sequence = useRef(0);
  const load = async () => {
    const [a, b] = await Promise.all([
      api<Page>(apps),
      api<{ items: Release[]; next: string | null }>(base + '/software-releases'),
    ]);
    if (mounted.current) {
      setPage(a);
      setReleasePage(b);
    }
  };
  const inspect = async (app: string) => {
    setRetryApp(app);
    const n = ++sequence.current;
    const result = await api<Journey>(apps + '/' + encodeURIComponent(app) + '/journey');
    if (mounted.current && n === sequence.current) {
      setJourney(result);
      setHealthClock(Date.now());
      setRetryApp('');
    }
    return result;
  };
  useEffect(() => {
    mounted.current = true;
    setLoading(true);
    setError('');
    void load()
      .catch((e) => {
        if (mounted.current) setError(message(e));
      })
      .finally(() => {
        if (mounted.current) setLoading(false);
      });
    return () => {
      mounted.current = false;
      sequence.current++;
    };
  }, [api, apps]);
  useEffect(() => {
    const update = () => setLink(readJourneyLink(location.hash));
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    if (!link || link.project !== projectId) return;
    let active = true;
    setEnvironmentDetail(undefined);
    setError('');
    void inspect(link.app)
      .then(async (j) => {
        if (!active) return;
        if (
          j.app.tenant !== link.tenant ||
          j.app.release !== link.release ||
          j.environment !== link.environment
        )
          throw Error('Deep link no longer matches the application scope.');
        if (link.view === 'environment') {
          const result = await api(
            base +
              '/tenants/' +
              encodeURIComponent(link.tenant) +
              '/environments/' +
              encodeURIComponent(link.environment) +
              '/platform',
          );
          if (active) setEnvironmentDetail(result);
        }
        if (active)
          requestAnimationFrame(() => {
            if (active) detail.current?.focus();
          });
      })
      .catch((e) => {
        if (active) {
          setJourney(undefined);
          setError(message(e));
        }
      });
    return () => {
      active = false;
    };
  }, [link, projectId, api]);
  useEffect(() => {
    const timer = setInterval(() => setHealthClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      if (mounted.current) setError(message(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const focus = () => requestAnimationFrame(() => heading.current?.focus());
  const mutation = (action: string, body: unknown) =>
    api<App>(apps + '/' + encodeURIComponent(selected!.id) + '/' + action, 'POST', body);
  const showHealth =
    journey?.health.observedAt !== null &&
    journey?.health.observedAt !== undefined &&
    (healthClock < journey.health.observedAt || healthClock - journey.health.observedAt >= 300000)
      ? 'unknown'
      : (journey?.health.status ?? 'unknown');
  const chosenRelease = releasePage?.items.find((x) => x.id === release);
  return (
    <section className="panel" aria-label="Golden-path application wizard">
      <h2>Golden-path application wizard</h2>
      <p>
        Project: {projectId}. Create an application, bind an existing published release and tenant,
        review, then run the trusted host driver. Mock runtime evidence is not live deployment
        evidence.
      </p>
      {loading && <p role="status">Loading applications and release inventory…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await load();
                if (retryApp || selected) await inspect(retryApp || selected!.id);
              })
            }
          >
            Reload current state
          </Button>
        </div>
      )}
      {!loading && page && page.items.length === 0 && <p>No applications yet. Create one below.</p>}
      {page && page.items.length > 0 && (
        <label className="field">
          Existing application
          <select
            disabled={busy}
            value={selected?.id ?? ''}
            onChange={(e) => {
              const value = e.target.value;
              setJourney(undefined);
              if (location.hash.startsWith('#golden-path?'))
                history.replaceState(null, '', location.pathname + location.search);
              setLink(null);
              if (value)
                void run(async () => {
                  await inspect(value);
                  focus();
                });
            }}
          >
            <option value="">Select application</option>
            {page.items.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.state})
              </option>
            ))}
          </select>
        </label>
      )}
      {page?.next && (
        <Button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const next = await api<Page>(apps + '?after=' + encodeURIComponent(page.next!));
              setPage({ items: [...page.items, ...next.items], next: next.next });
            })
          }
        >
          More applications
        </Button>
      )}
      {canEdit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api<App>(apps, 'POST', {
                id,
                name,
                team,
                description: 'Golden-path application',
                tags: [],
              });
              await load();
              await inspect(id);
              focus();
            });
          }}
        >
          <fieldset disabled={busy}>
            <legend>1. Create application</legend>
            <label className="field">
              Application key
              <input
                required
                pattern="[a-z0-9][a-z0-9-]{0,63}"
                value={id}
                onChange={(e) => setId(e.target.value)}
              />
            </label>
            <label className="field">
              Application name
              <input
                required
                pattern="[a-z0-9][a-z0-9-]{0,63}"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              Application team key
              <input
                required
                pattern="[a-z0-9][a-z0-9-]{0,63}"
                value={team}
                onChange={(e) => setTeam(e.target.value)}
              />
            </label>
            <Button type="submit">Create golden-path application</Button>
          </fieldset>
        </form>
      )}
      {selected && (
        <>
          <h3 tabIndex={-1} ref={heading}>
            Application: {selected.name}
          </h3>
          <p>
            State: {selected.state} · team: {selected.team} · revision: {selected.revision}
          </p>
          {canEdit && selected.state === 'draft' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await mutation('bind', { revision: selected.revision, tenant, release });
                  await inspect(selected.id);
                  focus();
                });
              }}
            >
              <fieldset disabled={busy}>
                <legend>2. Bind tenant and published release</legend>
                <label className="field">
                  Application tenant key
                  <input
                    required
                    pattern="[a-z0-9][a-z0-9-]{0,63}"
                    value={tenant}
                    onChange={(e) => setTenant(e.target.value)}
                  />
                </label>
                <label className="field">
                  Application release
                  <select required value={release} onChange={(e) => setRelease(e.target.value)}>
                    <option value="">Select published release</option>
                    {releasePage?.items
                      .filter(
                        (r) =>
                          r.status === 'published' &&
                          r.name === selected.name &&
                          r.owner === selected.team,
                      )
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.version}
                        </option>
                      ))}
                  </select>
                </label>
                {releasePage?.next && (
                  <Button
                    type="button"
                    onClick={() =>
                      void run(async () => {
                        const next = await api<{ items: Release[]; next: string | null }>(
                          base +
                            '/software-releases?after=' +
                            encodeURIComponent(releasePage.next!),
                        );
                        setReleasePage({
                          items: [...releasePage.items, ...next.items],
                          next: next.next,
                        });
                      })
                    }
                  >
                    More releases
                  </Button>
                )}
                {chosenRelease && <p>Selected release: {chosenRelease.version}</p>}
                <Button type="submit">Bind reviewed application scope</Button>
              </fieldset>
            </form>
          )}
          <p>
            Tenant: {selected.tenant ?? 'Not bound'} · Release: {selected.release ?? 'Not bound'}
          </p>
          {canEdit && selected.state === 'draft' && selected.tenant && selected.release && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  await mutation('transition', { revision: selected.revision, state: 'ready' });
                  await inspect(selected.id);
                  focus();
                });
              }}
            >
              <fieldset disabled={busy}>
                <legend>3. Review exact bindings</legend>
                <p>Review the tenant, release digest and application identity before confirming.</p>
                <Button type="submit">Confirm application ready</Button>
              </fieldset>
            </form>
          )}
          {canEdit &&
            selected.state === 'ready' &&
            (!journey?.operation || journey.operation.state === 'cancelled') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const scopeKey = JSON.stringify([
                      selected.id,
                      selected.revision,
                      environment,
                      journey?.operation?.id ?? null,
                    ]);
                    let key = requestKeys.current.get(scopeKey);
                    if (!key) {
                      key = 'journey-' + crypto.randomUUID();
                      requestKeys.current.set(scopeKey, key);
                    }
                    await mutation('start', { revision: selected.revision, key, environment });
                    await inspect(selected.id);
                    focus();
                  });
                }}
              >
                <fieldset disabled={busy}>
                  <legend>4. Start golden-path operation</legend>
                  <label className="field">
                    Application deployment environment
                    <select
                      required
                      value={environment}
                      onChange={(e) => setEnvironment(e.target.value)}
                    >
                      {allowed.map((e) => (
                        <option key={e}>{e}</option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" disabled={!environment}>
                    Start reviewed operation
                  </Button>
                </fieldset>
              </form>
            )}
          {journey?.operation && (
            <section aria-label="Application operation">
              <h3>5. Execution and connection</h3>
              <p role="status">Operation: {journey.operation.state}</p>
              {busy && <p role="status">Request in progress. Awaiting confirmed server state.</p>}
              <ol>
                {journey.operation.steps.map((s) => (
                  <li key={s.stage}>
                    {s.stage}: {s.state} · attempt {s.attempt}
                    {s.recovery ? ' · Recovery: ' + s.recovery : ''}
                  </li>
                ))}
              </ol>
              {operator.role === 'admin' &&
                journey.operation.state === 'active' &&
                !journey.operation.steps.some((s) => s.state === 'permanent') && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api(
                          base + '/application-operations/' + journey.operation!.id + '/advance',
                          'POST',
                          {},
                        );
                        await inspect(selected.id);
                        focus();
                      })
                    }
                  >
                    Advance or retry next stage
                  </Button>
                )}
              {journey.operation.state === 'active' && operator.role !== 'admin' && (
                <p>Awaiting trusted host execution by an administrator.</p>
              )}
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await inspect(selected.id);
                  })
                }
              >
                Refresh operation evidence
              </Button>
              <p role="status">
                Runtime health: {showHealth}
                {showHealth !== 'unknown' && journey.health.mode
                  ? ' (' + journey.health.mode + ')'
                  : ''}
              </p>
              {journey.health.observedAt !== null && (
                <p>Observed: {new Date(journey.health.observedAt).toISOString()}</p>
              )}
              {showHealth === 'unknown' && (
                <p>
                  No current authenticated health evidence. Refresh or reconnect through a trusted
                  provider.
                </p>
              )}
              {journey.metrics.length > 0 && (
                <details>
                  <summary>Developer journey metrics</summary>
                  <ul>
                    {journey.metrics.map((m) => (
                      <li key={m.stage + '/' + m.attempt}>
                        {m.stage} · {m.outcome} · {m.durationMs} ms
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          {journey?.release && (
            <section aria-label="Developer handoff">
              <h3>Developer handoff</h3>
              <p>
                {journey.release.name} {journey.release.version} · {journey.release.profile}
              </p>
              <p>
                Reviewed SHA-256: <code>{journey.release.digest}</code>
              </p>
              <p>
                Review before running any generated commands locally; this Console does not execute
                them.
              </p>
              <pre>{journey.handoff?.commands.join('\n') || 'No commands in reviewed plan.'}</pre>
              <p>README files: {journey.handoff?.readmes.join(', ') || 'None'}</p>
              <h4>Direct manifest dependencies</h4>
              {journey.handoff?.dependencies.length ? (
                <ul>
                  {journey.handoff.dependencies.map((d) => (
                    <li key={d.name + '/' + d.kind + '/' + d.range}>
                      {d.name} {d.range} ({d.kind}) — {d.manifests.join(', ')}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No direct package dependencies in reviewed manifests.</p>
              )}
            </section>
          )}
          {selected.tenant && selected.release && journey?.environment && (
            <p>
              <a
                href={journeyLink({
                  project: projectId,
                  app: selected.id,
                  tenant: selected.tenant,
                  release: selected.release,
                  environment: journey.environment,
                  view: 'release',
                })}
              >
                Open exact application release
              </a>
              {' · '}
              <a
                href={journeyLink({
                  project: projectId,
                  app: selected.id,
                  tenant: selected.tenant,
                  release: selected.release,
                  environment: journey.environment,
                  view: 'environment',
                })}
              >
                Open exact application environment
              </a>
            </p>
          )}
          {link &&
            link.project === projectId &&
            link.app === selected.id &&
            link.tenant === selected.tenant &&
            link.release === selected.release &&
            link.environment === journey?.environment && (
              <section className="panel">
                <h3 tabIndex={-1} ref={detail}>
                  {link.view === 'release'
                    ? 'Exact application release'
                    : 'Exact application environment'}
                </h3>
                <p>
                  {link.project} / {link.app} / {link.tenant} / {link.release} / {link.environment}
                </p>
                {link.view === 'release' ? (
                  <p>
                    {journey.release?.version} · {journey.release?.status} ·{' '}
                    {journey.release?.digest}
                  </p>
                ) : environmentDetail === undefined ? (
                  <p role="status">Loading environment details…</p>
                ) : (
                  <>
                    <p>
                      Environment platform record retrieved. This is configuration evidence, not
                      runtime health.
                    </p>
                    <p>
                      Tenant {link.tenant} · {link.environment}
                    </p>
                  </>
                )}
              </section>
            )}
        </>
      )}
    </section>
  );
}
