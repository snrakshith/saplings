import { useEffect, useState } from 'react';
import { requiredAriaAttributes } from '@saplings/sdk/accessibility';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';

type Component = {
  id: string;
  name: string;
  kind: string;
  owner: string;
  documentation: string | null;
  version: string | null;
  revision: number;
  status: string;
};
type Dependency = {
  id: string;
  name: string | null;
  kind: string | null;
  status: string | null;
  risk: 'missing' | 'archived' | null;
};
type Page<T> = { items: T[]; next: string | null };
type Graph = { id: string; outgoing: Page<Dependency>; incoming: Page<Dependency> };
type Evidence = {
  repository: string;
  commit: string;
  license: string | null;
  observedAt: string;
  refreshedBy: string;
};
type Ownership = {
  state: string;
  source?: 'organization-project';
  ownershipRevision?: number;
  organizationId?: string;
  team: { id: string; name: string; owner?: string; revision: number } | null;
  members: { principal: string; roleId: string | null }[];
};

export function CatalogComponents({
  api,
  operator,
  projectId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
}) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/catalog-components';
  const [page, setPage] = useState<Page<Component>>({ items: [], next: null });
  const [graph, setGraph] = useState<Graph>();
  const [details, setDetails] = useState<{
    id: string;
    evidence: Evidence | null;
    ownership: Ownership;
  }>();
  const [decisionPage,setDecisionPage]=useState<{componentId:string;items:{id:string;title:string;decision:string;owner:string;recordedAt:string;componentRevision:number}[];next?:string}>();
  const [decisionTitle,setDecisionTitle]=useState('');
  const [decisionBody,setDecisionBody]=useState('');
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [kind, setKind] = useState('service');
  const [documentation, setDocumentation] = useState('');
  const [version, setVersion] = useState('');
  const [targets, setTargets] = useState('');
  const [filter, setFilter] = useState({
    name: '',
    owner: '',
    team: '',
    version: '',
    releaseVersion: '',
    kind: '',
    status: '',
  });
  const [applied, setApplied] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canEdit = ['admin', 'editor'].includes(operator.role);
  const canArchive = ['admin', 'operator'].includes(operator.role);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void api<Page<Component>>(base).then(
      (result) => {
        if (active) {
          setPage(result);
          setLoading(false);
        }
      },
      (cause) => {
        if (active) {
          setError(message(cause));
          setLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [api, base]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function list(query = applied, cursor?: string) {
    const params = new URLSearchParams(query);
    if (cursor) params.set('cursor', cursor);
    setPage(await api<Page<Component>>(base + '?' + params.toString()));
    setGraph(undefined);
    setDetails(undefined);
    setDecisionPage(undefined);
  }

  async function inspect(id: string) {
    const path = base + '/' + encodeURIComponent(id);
    const [outgoing, incoming] = await Promise.all([
      api<Page<Dependency>>(path + '/outgoing'),
      api<Page<Dependency>>(path + '/incoming'),
    ]);
    setGraph({ id, outgoing, incoming });
    setTargets(outgoing.items.map((item) => item.id).join(', '));
  }

  return (
    <section className="panel" aria-label="Project component catalog">
      <h2>Project component catalog</h2>
      <p>
        Register software components and inspect their dependencies in {projectId}. Owner labels are
        descriptive; they do not grant access or verify team membership.
      </p>
      {error && <p role="alert">{error}</p>}
      {canEdit && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await api(base, 'POST', {
                id: name,
                name,
                owner,
                kind,
                version: version || null,
                documentation: documentation || null,
              });
              setName('');
              setDocumentation('');
              setVersion('');
              await list();
            });
          }}
        >
          <fieldset disabled={busy || loading}>
            <legend>Register component</legend>
            <label className="field">
              Component name
              <input
                required
                maxLength={64}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              Owner label
              <input
                required
                maxLength={64}
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
              />
            </label>
            <label className="field">
              Component kind
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                {['service', 'library', 'app', 'tool'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Component version (optional)
              <input maxLength={64} value={version} onChange={(e) => setVersion(e.target.value)} />
            </label>
            <label className="field">
              Documentation HTTPS URL
              <input
                type="url"
                maxLength={2048}
                value={documentation}
                onChange={(e) => setDocumentation(e.target.value)}
              />
            </label>
            <Button type="submit">Register component</Button>
          </fieldset>
        </form>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const query = new URLSearchParams(
            Object.entries(filter).filter(([, value]) => value),
          ).toString();
          void run(async () => {
            await list(query);
            setApplied(query);
          });
        }}
      >
        <fieldset disabled={busy || loading}>
          <legend>Filter components</legend>
          <label className="field">
            Exact component name
            <input
              value={filter.name}
              onChange={(e) => setFilter({ ...filter, name: e.target.value })}
            />
          </label>
          <label className="field">
            Owner label filter
            <input
              value={filter.owner}
              onChange={(e) => setFilter({ ...filter, owner: e.target.value })}
            />
          </label>
          <label className="field">
            Registered team key
            <input
              maxLength={64}
              value={filter.team}
              onChange={(e) => setFilter({ ...filter, team: e.target.value })}
            />
          </label>
          <label className="field">
            Exact component version
            <input
              maxLength={64}
              value={filter.version}
              onChange={(e) => setFilter({ ...filter, version: e.target.value })}
            />
          </label>
          <label className="field">
            Published version filter
            <input
              maxLength={64}
              value={filter.releaseVersion}
              onChange={(e) => setFilter({ ...filter, releaseVersion: e.target.value })}
            />
          </label>
          <label className="field">
            Kind filter
            <select
              value={filter.kind}
              onChange={(e) => setFilter({ ...filter, kind: e.target.value })}
            >
              <option value="">All</option>
              {['service', 'library', 'app', 'tool'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Status filter
            <select
              value={filter.status}
              onChange={(e) => setFilter({ ...filter, status: e.target.value })}
            >
              <option value="">All</option>
              <option>active</option>
              <option>archived</option>
            </select>
          </label>
          <Button type="submit">Apply filters</Button>
        </fieldset>
      </form>
      {loading ? (
        <p role="status">Loading components…</p>
      ) : !page.items.length && !error ? (
        <p>No matching components.</p>
      ) : null}
      {page.items.map((component) => (
        <section className="panel" key={component.id}>
          <h3>{component.name}</h3>
          <p>
            {component.kind} · {component.owner} · {component.version ?? 'unversioned'} ·{' '}
            {component.status} · revision {component.revision}
          </p>
          {component.documentation && (
            <a href={component.documentation} target="_blank" rel="noopener noreferrer">
              Documentation
            </a>
          )}
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const path = base + '/' + component.id;
                const [repo, ownership] = await Promise.all([
                  api<{ evidence: Evidence | null }>(path + '/repository-evidence'),
                  api<Ownership>(path + '/ownership'),
                ]);
                setDetails({ id: component.id, evidence: repo.evidence, ownership });
              })
            }
          >
            Inspect ownership and repository
          </Button>
          <Button type="button" disabled={busy} {...requiredAriaAttributes({name:'Architecture decisions for '+component.name,accessibleName:true,keyboardActions:['Enter','Space'],focusStrategy:'native button',knownLimitations:[]})} onClick={()=>void run(async()=>{
            const result=await api<{items:NonNullable<typeof decisionPage>['items'];next?:string}>(base+'/'+encodeURIComponent(component.id)+'/decisions');
            setDecisionPage({componentId:component.id,...result});setDecisionTitle('');setDecisionBody('');
          })}>Architecture decisions</Button>
          {decisionPage?.componentId===component.id && <section aria-label={'Architecture decisions for '+component.name}>
            <h4>Architecture decisions</h4>
            {!decisionPage.items.length&&<p>No decisions on this page.</p>}
            {decisionPage.items.map(item=><article key={item.id}><h5>{item.title}</h5><p>{item.decision}</p><p>Recorded by {item.owner} · revision {item.componentRevision} · {item.recordedAt}</p></article>)}
            {decisionPage.next&&<Button type="button" disabled={busy} onClick={()=>void run(async()=>{
              const result=await api<{items:NonNullable<typeof decisionPage>['items'];next?:string}>(base+'/'+encodeURIComponent(component.id)+'/decisions?after='+encodeURIComponent(decisionPage.next!));
              setDecisionPage({componentId:component.id,...result});
            })}>Next decisions page</Button>}
            {canEdit&&component.status==='active'&&<form onSubmit={event=>{event.preventDefault();void run(async()=>{
              const path=base+'/'+encodeURIComponent(component.id)+'/decisions';
              await api(path,'POST',{id:crypto.randomUUID(),title:decisionTitle,decision:decisionBody,expectedRevision:component.revision});
              const result=await api<{items:NonNullable<typeof decisionPage>['items'];next?:string}>(path);
              setDecisionPage({componentId:component.id,...result});setDecisionTitle('');setDecisionBody('');
            });}}>
              <label className="field">Decision title<input required maxLength={200} value={decisionTitle} onChange={e=>setDecisionTitle(e.target.value)}/></label>
              <label className="field">Decision<textarea required maxLength={4096} value={decisionBody} onChange={e=>setDecisionBody(e.target.value)}/></label>
              <Button type="submit" disabled={busy}>Record decision</Button>
            </form>}
          </section>}
          {details?.id === component.id && (
            <section aria-label="Catalog ownership and repository">
              <p>
                Ownership:{' '}
                {details.ownership.team
                  ? details.ownership.team.name +
                    (details.ownership.team.owner
                      ? ' · owner ' + details.ownership.team.owner
                      : '') +
                    ' · revision ' +
                    (details.ownership.ownershipRevision ?? details.ownership.team.revision)
                  : 'Unverified or inaccessible'}
              </p>
              {details.ownership.source === 'organization-project' && (
                <p>
                  Inherited from the current organization project owner; member details are
                  available in Teams.
                </p>
              )}
              {details.ownership.team && details.ownership.source !== 'organization-project' && (
                <ul>
                  {details.ownership.members.map((m) => (
                    <li key={m.principal}>
                      {m.principal} · {m.roleId ?? 'member'}
                    </li>
                  ))}
                </ul>
              )}
              <p>Repository: {details.evidence?.repository ?? 'Unknown'}</p>
              <p>Commit: {details.evidence?.commit ?? 'Unknown'}</p>
              <p>License: {details.evidence?.license ?? 'Unknown'}</p>
              {details.evidence && (
                <p>
                  Observed: {details.evidence.observedAt} · refreshed by{' '}
                  {details.evidence.refreshedBy}
                </p>
              )}
            </section>
          )}
          {canEdit && component.status === 'active' && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                const commit = window.prompt('Exact repository commit SHA');
                if (commit)
                  void run(async () => {
                    const result = await api<{ component: Component; evidence: Evidence }>(
                      base + '/' + component.id + '/repository-refresh',
                      'POST',
                      { commit, revision: component.revision },
                    );
                    setPage((current) => ({
                      ...current,
                      items: current.items.map((item) =>
                        item.id === component.id ? result.component : item,
                      ),
                    }));
                    setDetails((current) =>
                      current?.id === component.id
                        ? { ...current, evidence: result.evidence }
                        : undefined,
                    );
                  });
              }}
            >
              Refresh repository evidence
            </Button>
          )}
          <Button
            type="button"
            disabled={busy}
            onClick={() => void run(() => inspect(component.id))}
          >
            Inspect dependencies
          </Button>
          {canArchive && component.status === 'active' && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    'Archive this component? Active consumers will block this action.',
                  )
                )
                  return;
                void run(async () => {
                  await api(base + '/' + component.id + '/archive', 'POST', {
                    revision: component.revision,
                  });
                  await list();
                });
              }}
            >
              Archive component
            </Button>
          )}
          {graph?.id === component.id && (
            <>
              {(['outgoing', 'incoming'] as const).map((direction) => (
                <section
                  key={direction}
                  aria-label={direction === 'incoming' ? 'Consumers' : 'Dependencies'}
                >
                  <h4>{direction === 'incoming' ? 'Consumers' : 'Dependencies'}</h4>
                  {!graph[direction].items.length && <p>None.</p>}
                  <ul>
                    {graph[direction].items.map((item) => (
                      <li key={item.id}>
                        {item.name ?? item.id} · {item.kind ?? 'unknown'}
                        {item.risk && <strong> · {item.risk}</strong>}
                      </li>
                    ))}
                  </ul>
                  {graph[direction].next && (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const result = await api<Page<Dependency>>(
                            base +
                              '/' +
                              component.id +
                              '/' +
                              direction +
                              '?after=' +
                              encodeURIComponent(graph[direction].next!),
                          );
                          setGraph({ ...graph, [direction]: result });
                        })
                      }
                    >
                      Next {direction === 'incoming' ? 'consumers' : 'dependencies'} page
                    </Button>
                  )}
                </section>
              ))}
              {canEdit && component.status === 'active' && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void run(async () => {
                      const updated = await api<Component>(
                        base + '/' + component.id + '/dependencies',
                        'POST',
                        {
                          revision: component.revision,
                          targets: targets
                            .split(',')
                            .map((value) => value.trim())
                            .filter(Boolean),
                        },
                      );
                      setPage((current) => ({
                        ...current,
                        items: current.items.map((item) =>
                          item.id === updated.id ? updated : item,
                        ),
                      }));
                      await inspect(component.id);
                    });
                  }}
                >
                  <label className="field">
                    Dependency component keys (comma separated)
                    <input
                      disabled={busy}
                      value={targets}
                      onChange={(e) => setTargets(e.target.value)}
                    />
                  </label>
                  <Button type="submit" disabled={busy}>
                    Save dependencies
                  </Button>
                </form>
              )}
            </>
          )}
        </section>
      ))}
      {page.next && (
        <Button
          type="button"
          disabled={busy}
          onClick={() => void run(() => list(applied, page.next!))}
        >
          Next component page
        </Button>
      )}
      <Button type="button" disabled={busy || loading} onClick={() => void run(() => list())}>
        Refresh components
      </Button>
    </section>
  );
}
