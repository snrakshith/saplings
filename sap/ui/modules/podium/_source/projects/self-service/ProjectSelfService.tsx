import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type {
  CategoryId,
  ProviderReadiness,
  CiEvidence,
  LiveOperation,
  MockOperation,
  ProvisioningOptions,
  ProvisioningPreview,
} from '../../../project-provisioning.js';
import { type consoleApi, message } from '../../api.js';

const titles: Record<CategoryId, string> = {
  'api-as-a-service': 'API as a Service',
  'internal-enterprise-tools': 'Internal Enterprise Tools',
  'mobile-saas': 'Mobile SaaS',
};

export function ProjectSelfService({
  api,
  operatorId,
  openProject,
}: {
  api: ReturnType<typeof consoleApi>;
  operatorId?: string;
  openProject?: (id: string) => Promise<void>;
}) {
  const [options, setOptions] = useState<ProvisioningOptions>();
  const [category, setCategory] = useState<CategoryId>('api-as-a-service');
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const draftKey = operatorId ? 'saplings-provisioning-draft:' + operatorId : undefined;
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [owner, setOwner] = useState('');
  const [repository, setRepository] = useState('');
  const [preview, setPreview] = useState<ProvisioningPreview>();
  const [destinationCheck, setDestinationCheck] = useState<string>();
  const [diagnostics, setDiagnostics] = useState<{
    counts: Record<string, number>;
    oldestQueuedAgeMs: number | null;
    alerts: string[];
    mock: { counts: Record<string, number>; alerts: string[] };
  }>();
  const [mockPipeline, setMockPipeline] = useState<LiveOperation[]>([]);
  const [providerReadiness, setProviderReadiness] = useState<ProviderReadiness>();
  const [ci, setCi] = useState<Record<string, CiEvidence>>({});
  const [live, setLive] = useState<LiveOperation[]>([]);
  const [history, setHistory] = useState<MockOperation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadingError, setLoadingError] = useState('');
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const requestKey = useRef('');
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const choice = options?.templates.find((item) => item.id === category);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      api<ProvisioningOptions>(
        '/project-provisioning/options',
        'GET',
        undefined,
        undefined,
        undefined,
        controller.signal,
      ),
      api<MockOperation[]>(
        '/project-provisioning/mock-operations',
        'GET',
        undefined,
        undefined,
        undefined,
        controller.signal,
      ),
      api<LiveOperation[]>(
        '/project-provisioning/operations',
        'GET',
        undefined,
        undefined,
        undefined,
        controller.signal,
      ),
      api<LiveOperation[]>(
        '/project-provisioning/mock-pipeline',
        'GET',
        undefined,
        undefined,
        undefined,
        controller.signal,
      ),
    ])
      .then(([configuration, operations, liveOperations, simulations]) => {
        if (controller.signal.aborted) return;
        setOptions(configuration);
        setOwner(configuration.owners[0] ?? '');
        const first = configuration.templates.find((item) => item.available);
        if (first) setCategory(first.id);
        setHistory(operations);
        setLive(liveOperations);
        setMockPipeline(simulations);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setLoadingError(message(cause));
      });
    return () => controller.abort();
  }, [api]);

  useEffect(() => {
    if (!options || draftLoaded) return;
    if (draftKey)
      try {
        const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
        if (saved && typeof saved === 'object') {
          if (typeof saved.id === 'string' && saved.id.length <= 40) setId(saved.id);
          if (typeof saved.name === 'string' && saved.name.length <= 100) setName(saved.name);
          if (typeof saved.repository === 'string' && saved.repository.length <= 100)
            setRepository(saved.repository);
          if (options.owners.includes(saved.owner)) setOwner(saved.owner);
          const restored = options.templates.find((t) => t.id === saved.category && t.available);
          if (restored) setCategory(restored.id);
        }
      } catch {
        /* Draft is optional. */
      }
    setDraftLoaded(true);
  }, [options, draftLoaded, draftKey]);
  useEffect(() => {
    if (draftKey && draftLoaded)
      try {
        sessionStorage.setItem(draftKey, JSON.stringify({ id, name, repository, owner, category }));
      } catch {
        /* Do not persist credentials, descriptions, review or operation tokens. */
      }
  }, [draftKey, draftLoaded, id, name, repository, owner, category]);
  function invalidate() {
    setPreview(undefined);
    setDestinationCheck(undefined);
    requestKey.current = '';
    setError('');
  }

  async function review() {
    if (pending.current || !choice?.available || !owner) return;
    pending.current = true;
    setBusy(true);
    invalidate();
    try {
      const result = await api<ProvisioningPreview>('/project-provisioning/preview', 'POST', {
        id,
        name,
        ...(description.trim() ? { description: description.trim() } : {}),
        category,
        foundation: choice.foundation,
        owner,
        repository: repository || id,
        visibility: 'private',
      });
      requestKey.current = crypto.randomUUID();
      setPreview(result);
    } catch (cause) {
      setError(message(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function downloadArchive() {
    if (!preview || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ filename: string; sha256: string; base64: string }>(
        '/project-provisioning/preview/' + preview.id + '/archive',
        'POST',
        { digest: preview.digest },
      );
      const bytes = Uint8Array.from(atob(result.base64), (c) => c.charCodeAt(0));
      const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('');
      if (
        actual !== result.sha256 ||
        (preview.provenance && actual !== preview.provenance.archiveSha256)
      )
        throw Error('Reviewed archive digest mismatch.');
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-tar' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = result.filename;
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (cause) {
      setError(message(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function simulate() {
    if (pending.current || !preview || !options?.mockEnabled || !requestKey.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const operation = await api<MockOperation>('/project-provisioning/mock-operations', 'POST', {
        previewId: preview.id,
        digest: preview.digest,
        idempotencyKey: requestKey.current,
      });
      setHistory((items) =>
        [operation, ...items.filter((item) => item.id !== operation.id)].slice(0, 50),
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function runMock(operation?: LiveOperation) {
    if (
      pending.current ||
      !options?.mockPipelineEnabled ||
      (!operation && (!preview || !requestKey.current))
    )
      return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = operation
        ? await api<LiveOperation>(
            '/project-provisioning/mock-pipeline/' + operation.id + '/recover',
            'POST',
            {},
          )
        : await api<LiveOperation>('/project-provisioning/mock-pipeline', 'POST', {
            previewId: preview!.id,
            digest: preview!.digest,
            idempotencyKey: requestKey.current,
          });
      setMockPipeline((items) =>
        [result, ...items.filter((item) => item.id !== result.id)].slice(0, 50),
      );
    } catch (cause) {
      setError(message(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function readCi(operation: LiveOperation) {
    setError('');
    try {
      const evidence = await api<CiEvidence>(
        '/project-provisioning/operations/' + operation.id + '/ci-evidence',
        'POST',
        {},
      );
      setCi((current) => ({ ...current, [operation.id]: evidence }));
    } catch (cause) {
      setError(message(cause));
    }
  }

  useEffect(() => {
    if (
      !options?.backgroundLiveEnabled ||
      !live.some((op) => op.state === 'queued' || op.state === 'running')
    )
      return;
    const controller = new AbortController();
    let polling = false;
    const timer = setInterval(() => {
      if (polling || pending.current) return;
      polling = true;
      void api<LiveOperation[]>(
        '/project-provisioning/operations',
        'GET',
        undefined,
        undefined,
        undefined,
        controller.signal,
      )
        .then((items) => {
          if (!controller.signal.aborted) setLive(items);
        })
        .catch(() => undefined)
        .finally(() => {
          polling = false;
        });
    }, 2000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [api, options?.backgroundLiveEnabled, live]);

  async function liveAction(
    action:
      'submit' | 'advance' | 'resume' | 'cancel' | 'retry' | 'reconcile' | 'background-revoke',
    operation?: LiveOperation,
  ) {
    if (pending.current || (action !== 'cancel' && !options?.liveEnabled)) return;
    if (
      action === 'submit' &&
      (!preview ||
        !requestKey.current ||
        !window.confirm('Create a real private GitHub repository from this reviewed source?'))
    )
      return;
    if (action !== 'submit' && !operation) return;
    if (
      action === 'reconcile' &&
      !window.confirm(
        'Read remote evidence only and resume only if the reviewed operation is proven?',
      )
    )
      return;
    if (
      action === 'resume' &&
      !window.confirm('Continue the reviewed live provisioning operation?')
    )
      return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      let result =
        action === 'submit'
          ? await api<LiveOperation>('/project-provisioning/operations', 'POST', {
              previewId: preview!.id,
              digest: preview!.digest,
              idempotencyKey: requestKey.current,
            })
          : action === 'resume'
            ? options?.backgroundLiveEnabled
              ? await api<LiveOperation>(
                  '/project-provisioning/operations/' + operation!.id + '/background',
                  'POST',
                  {},
                )
              : await api<LiveOperation>('/project-provisioning/operations/' + operation!.id)
            : await api<LiveOperation>(
                '/project-provisioning/operations/' + operation!.id + '/' + action,
                'POST',
                {},
              );
      const show = (value: LiveOperation) =>
        setLive((items) => [value, ...items.filter((item) => item.id !== value.id)].slice(0, 50));
      show(result);
      // One user confirmation, bounded sequential requests, fresh server authorization at each stage.
      // Stop on network uncertainty or unmount; never blindly replay mutations.
      if (!options?.backgroundLiveEnabled && (action === 'submit' || action === 'resume'))
        for (let n = 0; n < 5 && mounted.current && result.state === 'queued'; n++) {
          result = await api<LiveOperation>(
            '/project-provisioning/operations/' + result.id + '/advance',
            'POST',
            {},
          );
          show(result);
        }
    } catch (cause) {
      setError(message(cause));
      try {
        setLive(await api<LiveOperation[]>('/project-provisioning/operations'));
      } catch {
        /* read-only refresh failure */
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-busy={busy}>
      <h2>Create from an existing application template</h2>
      <p>
        Review exact generated source.{' '}
        {options?.liveEnabled
          ? 'Live provider configured; only qualified snapshots may be submitted.'
          : 'Live GitHub publishing is not enabled.'}{' '}
        Simulation does not create a repository or an active project.
      </p>
      {loadingError && <p role="alert">{loadingError}</p>}
      {!options && !loadingError && <p role="status">Loading existing templates…</p>}
      {options && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void review();
          }}
        >
          <fieldset disabled={busy}>
            <legend>Template and destination</legend>
            <label>
              Application template
              <select
                value={category}
                onChange={(event) => {
                  invalidate();
                  setCategory(event.target.value as CategoryId);
                }}
              >
                {options.templates.map((item) => (
                  <option key={item.id} value={item.id} disabled={!item.available}>
                    {titles[item.id]}
                    {item.available ? '' : ' — unavailable'}
                  </option>
                ))}
              </select>
            </label>
            {choice && (
              <p>
                {choice.scope} · Foundation: {choice.foundation}. {choice.remaining}
              </p>
            )}
            <label>
              Project key
              <input
                required
                maxLength={40}
                pattern="[a-z][a-z0-9]*(?:-[a-z0-9]+)*"
                value={id}
                onChange={(event) => {
                  invalidate();
                  setId(event.target.value);
                }}
              />
            </label>
            <label>
              Project name
              <input
                required
                maxLength={100}
                value={name}
                onChange={(event) => {
                  invalidate();
                  setName(event.target.value);
                }}
              />
            </label>
            <label>
              Project description (catalog metadata only)
              <textarea
                maxLength={500}
                value={description}
                onChange={(event) => {
                  invalidate();
                  setDescription(event.target.value);
                }}
              />
            </label>
            <p>
              Final project key: {id || 'Not set'}. Repository: {owner || 'Not set'}/
              {(repository || id).toLowerCase() || 'Not set'}.
            </p>
            <label>
              GitHub owner
              <select
                required
                value={owner}
                onChange={(event) => {
                  invalidate();
                  setOwner(event.target.value);
                  setProviderReadiness(undefined);
                }}
              >
                {!options.owners.length && <option value="">No owner configured</option>}
                {options.owners.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Repository name (defaults to project key)
              <input
                maxLength={100}
                value={repository}
                onChange={(event) => {
                  invalidate();
                  setRepository(event.target.value);
                }}
              />
            </label>
            {options.liveEnabled && owner && (
              <Button
                type="button"
                onClick={() =>
                  void api<ProviderReadiness>(
                    '/project-provisioning/provider-readiness/' + encodeURIComponent(owner),
                  )
                    .then(setProviderReadiness)
                    .catch((cause) => setError(message(cause)))
                }
              >
                Check installation readiness
              </Button>
            )}
            {providerReadiness?.owner === owner && (
              <p>
                Provider: {providerReadiness.status}. Installation:{' '}
                {providerReadiness.installationId ?? 'Not verified'}. Required checks:{' '}
                {providerReadiness.checks.join(', ') || 'None configured'}.
              </p>
            )}
            <p>Visibility: private. Existing default foundation only.</p>
            <Button type="submit" disabled={!choice?.available || !owner || busy}>
              Review project source
            </Button>
          </fieldset>
        </form>
      )}
      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert">
          {error}
        </p>
      )}
      {preview && (
        <section>
          <h3>Reviewed source</h3>
          <p>
            {preview.input.owner}/{preview.input.repository} · {titles[preview.input.category]} ·{' '}
            {preview.manifest.length} files
          </p>
          <p>
            Source commit:{' '}
            <code>
              {preview.sourceCommit ?? 'Unavailable — not qualified for live publication'}
            </code>
          </p>
          <p>
            Plan digest: <code>{preview.digest}</code>
          </p>
          <p>
            Foundation: {preview.input.foundation}. Visibility: {preview.input.visibility}.
          </p>
          {preview.input.description && <p>{preview.input.description}</p>}
          {preview.provenance && (
            <details>
              <summary>Source provenance and dependency versions</summary>
              <p>
                Template assets: <code>{preview.provenance.assetDigest}</code>
              </p>
              <p>
                Archive SHA-256: <code>{preview.provenance.archiveSha256}</code>
              </p>
              <p>
                Application name substitution: {preview.provenance.substitutions.applicationName}.
                Git mode: {preview.provenance.fileMode} (regular files only).
              </p>
              <ul>
                {preview.provenance.packages.map((p) => (
                  <li key={p.name}>
                    {p.name}@{p.version}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Button type="button" disabled={busy} onClick={() => void downloadArchive()}>
            Download reviewed source archive
          </Button>
          {preview.qualification && (
            <section>
              <h4>Source preflight</h4>
              <p>
                {preview.qualification.workflowCount} existing workflows.{' '}
                {preview.qualification.blockers.length
                  ? 'Live publication blocked by preflight.'
                  : 'Local preflight passed; independent qualification still required.'}
              </p>
              <ul>
                {preview.qualification.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </section>
          )}
          {options?.liveEnabled && (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void api<{ availability: string }>(
                  '/project-provisioning/preview/' + preview.id + '/destination',
                  'POST',
                  { digest: preview.digest },
                )
                  .then((result) => setDestinationCheck(result.availability))
                  .catch((cause) => setError(message(cause)))
              }
            >
              Inspect repository destination
            </Button>
          )}
          {destinationCheck && (
            <p role="status">
              {destinationCheck === 'exists'
                ? 'Repository already exists. Never overwrite.'
                : destinationCheck === 'unconfirmed'
                  ? 'Not visible to this installation; availability is not guaranteed.'
                  : 'Destination could not be confirmed.'}
            </p>
          )}
          <p>Review expires: {new Date(preview.expiresAt).toLocaleString()}</p>
          <details>
            <summary>Exact source file manifest (SHA-256)</summary>
            <ul>
              {preview.manifest.map((file) => (
                <li key={file.path}>
                  <code>{file.path}</code> ({file.bytes} bytes) <code>{file.sha256}</code>
                </li>
              ))}
            </ul>
          </details>
          <Button
            type="button"
            disabled={busy || !options?.mockEnabled}
            onClick={() => void simulate()}
          >
            Run provisioning simulation
          </Button>
          {options?.mockPipelineEnabled && (
            <Button type="button" disabled={busy} onClick={() => void runMock()}>
              Run full mock provisioning
            </Button>
          )}
          {!options?.mockEnabled && <p>Simulation is disabled by the host.</p>}
          {options?.liveEnabled && (
            <Button
              type="button"
              disabled={
                busy ||
                !preview.sourceCommit ||
                !options.qualifiedCategories?.includes(preview.input.category) ||
                Boolean(preview.qualification?.blockers.length)
              }
              onClick={() => void liveAction('submit')}
            >
              Create &amp; Publish
            </Button>
          )}
        </section>
      )}
      <h3>Provisioning diagnostics</h3>
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void api<NonNullable<typeof diagnostics>>('/project-provisioning/diagnostics')
            .then(setDiagnostics)
            .catch((cause) => setError(message(cause)))
        }
      >
        Refresh operational diagnostics
      </Button>
      {diagnostics && (
        <section aria-label="Provisioning diagnostics">
          <p>
            Live:{' '}
            {Object.entries(diagnostics.counts)
              .map(([state, count]) => state + ': ' + count)
              .join(' · ')}
          </p>
          <p>
            Oldest queued:{' '}
            {diagnostics.oldestQueuedAgeMs === null
              ? 'none'
              : Math.floor(diagnostics.oldestQueuedAgeMs / 1000) + ' seconds'}
          </p>
          <p>
            Mock:{' '}
            {Object.entries(diagnostics.mock.counts)
              .map(([state, count]) => state + ': ' + count)
              .join(' · ')}
          </p>
          <ul>
            {[
              ...diagnostics.alerts,
              ...diagnostics.mock.alerts.map((alert) => 'Mock: ' + alert),
            ].map((alert, index) => (
              <li key={index}>{alert}</li>
            ))}
          </ul>
        </section>
      )}
      <h3>Live provisioning history</h3>
      {options?.backgroundLiveEnabled && (
        <p>
          Host background execution is enabled for local admin with a ten-minute review-bound
          authorization. Revocation prevents subsequent claims but does not cancel an in-flight
          provider request. Continue explicitly if approval expires.
        </p>
      )}
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void api<LiveOperation[]>('/project-provisioning/operations')
            .then(setLive)
            .catch((cause) => setError(message(cause)))
        }
      >
        Refresh live status
      </Button>
      {!live.length && <p>No live operations recorded.</p>}
      {live.map((operation) => (
        <details key={operation.id} open>
          <summary>
            {operation.input.owner}/{operation.input.repository} — {operation.state}
          </summary>
          <p>Stage: {operation.stage}</p>
          {operation.repository && (
            <p>
              <a href={operation.repository.url} target="_blank" rel="noreferrer">
                GitHub repository
              </a>
            </p>
          )}
          {operation.repository && (
            <p>
              HTTPS clone: <code>{operation.repository.url}.git</code>
            </p>
          )}
          {operation.commit && (
            <p>
              Commit: <code>{operation.commit}</code>
            </p>
          )}
          {operation.commit && options?.liveEnabled && (
            <Button type="button" disabled={busy} onClick={() => void readCi(operation)}>
              Refresh commit CI evidence
            </Button>
          )}
          {ci[operation.id] && (
            <p>
              Observed CI runs: {ci[operation.id].status} ({ci[operation.id].runs.length} runs).
              This is not an application deployment or complete security attestation.
            </p>
          )}
          {operation.registration?.kind === 'live' && (
            <>
              <p>Registered project: {operation.registration.projectId}.</p>
              {openProject && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void openProject(operation.registration!.projectId).catch((cause) =>
                      setError(message(cause)),
                    )
                  }
                >
                  Open registered project and catalog
                </Button>
              )}
            </>
          )}
          {operation.reason && <p role="alert">{operation.reason}</p>}
          {operation.state === 'running' && (
            <p>Execution is in progress or interrupted. Never repeat an uncertain mutation.</p>
          )}
          {operation.state === 'reconciliation_required' && (
            <p>
              Operator investigation required; automatic replay is disabled. Only failed read-back
              or local registration can be requeued after backoff.
            </p>
          )}
          {['reconciliation_required', 'running'].includes(operation.state) &&
            operation.repository &&
            options?.liveEnabled && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void liveAction('reconcile', operation)}
              >
                Reconcile verified remote evidence
              </Button>
            )}
          {operation.state === 'reconciliation_required' &&
            ['verify', 'register'].includes(operation.stage) &&
            options?.liveEnabled && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => void liveAction('retry', operation)}
              >
                Requeue safe verification
              </Button>
            )}
          <ul>
            {operation.journal.map((entry, index) => (
              <li key={index}>
                {entry.stage}: {entry.outcome} · {new Date(entry.at).toLocaleString()}
              </li>
            ))}
          </ul>
          {options?.backgroundLiveEnabled && ['queued', 'running'].includes(operation.state) && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void liveAction('background-revoke', operation)}
            >
              Revoke background authorization
            </Button>
          )}
          {operation.state === 'queued' && options?.liveEnabled && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void liveAction('resume', operation)}
            >
              Continue remaining stages
            </Button>
          )}
          {operation.state === 'queued' && operation.stage === 'create' && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => void liveAction('cancel', operation)}
            >
              Cancel
            </Button>
          )}
        </details>
      ))}
      <h3>Full mock provisioning history</h3>
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void api<LiveOperation[]>('/project-provisioning/mock-pipeline')
            .then(setMockPipeline)
            .catch((cause) => setError(message(cause)))
        }
      >
        Refresh mock status
      </Button>
      {!mockPipeline.length && <p>No full mock operations recorded.</p>}
      {mockPipeline.map((operation) => (
        <details key={operation.id} open>
          <summary>
            MOCK ONLY — {operation.input.owner}/{operation.input.repository} · {operation.state}
          </summary>
          <p>Stage: {operation.stage}. No GitHub repository or active IDP project is created.</p>
          {operation.repository && (
            <p>
              Mock repository ID: <code>{operation.repository.id}</code>
            </p>
          )}
          {operation.commit && (
            <p>
              Mock commit: <code>{operation.commit}</code>
            </p>
          )}
          {operation.registration && (
            <p>Simulated catalog registration: {operation.registration.projectId}</p>
          )}
          {operation.reason && <p role="alert">{operation.reason}</p>}
          <ul>
            {operation.journal.map((entry, index) => (
              <li key={index}>
                {entry.stage}: {entry.outcome}
              </li>
            ))}
          </ul>
          {['reconciliation_required', 'running'].includes(operation.state) &&
            options?.mockPipelineEnabled && (
              <Button type="button" disabled={busy} onClick={() => void runMock(operation)}>
                Recover mock operation
              </Button>
            )}
        </details>
      ))}
      <h3>Simulation history</h3>
      {history.length === 0 && <p>No simulations recorded.</p>}
      {history.map((operation) => (
        <details key={operation.id}>
          <summary>
            {operation.input.owner}/{operation.input.repository} — simulated only
          </summary>
          <p>
            Operation: <code>{operation.id}</code>
          </p>
          <p>
            Mock receipt: <code>{operation.receipt}</code>
          </p>
          <ul>
            {operation.steps.map((step) => (
              <li key={step.stage}>
                {step.stage}: {step.status}
              </li>
            ))}
          </ul>
          <p>
            No remote repository, commit, governance or catalog registration exists as a result of
            this simulation.
          </p>
        </details>
      ))}
    </section>
  );
}
