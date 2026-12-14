import { useEffect, useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { Environment } from '../../environments.js';
import { domains, type TenantSetup } from '../../onboarding.js';
import { RuntimeDomainVerification } from './RuntimeDomainVerification.js';
import { DriftReconciliation } from './DriftReconciliation.js';
import { SetupReview } from './SetupReview.js';
import { OnboardingAdapterBinding } from './OnboardingAdapterBinding.js';
import {
  readiness,
  dashboard,
  adapterStage,
  type Dashboard,
  type MinerEvidence,
} from '../../onboarding/readiness.js';
import { download, message, type consoleApi } from '../api.js';
import { areas } from './sections.js';

type Adapter = { id: string; category: string };
type Detail = Parameters<typeof adapterStage>[0];

export function OnboardingReadiness({
  api,
  path,
  projectId,
  tenantId,
  environment,
  drafts,
  navigate,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  projectId: string;
  tenantId: string;
  environment?: Environment;
  drafts: TenantSetup;
  navigate: (tab: Dashboard) => void;
}) {
  const [inventory, setInventory] = useState<MinerEvidence>();
  const [adapters, setAdapters] = useState<Adapter[]>([]);
  const [adapter, setAdapter] = useState('');
  const [detail, setDetail] = useState<Detail>();
  const [targets, setTargets] = useState<string[]>([]);
  const [runtime, setRuntime] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [observed, setObserved] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const scoped = path + '/environments/' + environment;
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    try {
      await action(controller.signal);
    } catch (cause) {
      if (!controller.signal.aborted) setError(message(cause));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Onboarding readiness">
      <h2>Runtime readiness and integration verification</h2>
      <p>
        Saved drafts are not deployed. Runtime evidence is scoped to the selected environment and is
        a point-in-time observation.
      </p>
      {!environment ? (
        <p>
          Select a specific environment to inspect runtime evidence or export a deployment manifest.
        </p>
      ) : (
        <>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async (signal) => {
                setRuntime('');
                setTargets([]);
                setAdapters([]);
                setAdapter('');
                setDetail(undefined);
                setInventory(undefined);
                setObserved('');
                setToken('');
                const [target, lifecycle, catalog] = await Promise.allSettled([
                  api<{ environments: string[] }>(
                    path + '/services/targets',
                    'GET',
                    undefined,
                    undefined,
                    undefined,
                    signal,
                  ),
                  api<{
                    configured: boolean;
                    mode: string | null;
                    record: { status: string } | null;
                  }>(scoped + '/runtime-tenant', 'GET', undefined, undefined, undefined, signal),
                  api<Adapter[]>(
                    scoped + '/adapters',
                    'GET',
                    undefined,
                    undefined,
                    undefined,
                    signal,
                  ),
                ]);
                if (signal.aborted) return;
                if (target.status === 'fulfilled') setTargets(target.value.environments);
                if (catalog.status === 'fulfilled') setAdapters(catalog.value);
                if (lifecycle.status === 'fulfilled') {
                  const value = lifecycle.value;
                  setRuntime(
                    value.configured
                      ? (value.mode === 'live' ? 'Live' : 'Fixture') +
                          ': ' +
                          (value.record?.status ?? 'not provisioned')
                      : 'No configured runtime',
                  );
                } else setRuntime('Runtime status unavailable');
                if ([target, lifecycle, catalog].some((result) => result.status === 'rejected'))
                  setError(
                    'Some evidence is unavailable or access was denied. No readiness is inferred.',
                  );
              })
            }
          >
            Inspect environment connections
          </Button>
          {runtime && <p>Tenant lifecycle: {runtime}</p>}
          {targets.includes(environment) && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const credential = token;
                setToken('');
                setInventory(undefined);
                setObserved('');
                void run(async (signal) => {
                  const result = await api<MinerEvidence>(
                    path + '/services/miner',
                    'GET',
                    undefined,
                    credential,
                    environment,
                    signal,
                  );
                  if (signal.aborted) return;
                  if (!Array.isArray(result.flags) || !Array.isArray(result.events))
                    throw Error('Unexpected runtime inventory.');
                  setInventory(result);
                  setObserved(new Date().toISOString());
                });
              }}
            >
              <label className="field">
                Application operator token (not saved)
                <input
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  required
                />
              </label>
              <Button type="submit" disabled={busy || !token.trim()}>
                Compare Miner flags and event schemas
              </Button>
            </form>
          )}
          {targets.includes(environment) && (
            <>
              <RuntimeDomainVerification
                api={api}
                path={path}
                environment={environment}
                drafts={drafts}
              />
              <DriftReconciliation
                api={api}
                path={path}
                environment={environment}
                drafts={drafts}
              />
            </>
          )}
          {adapters.length > 0 && (
            <>
              <label className="field">
                Registered adapter
                <select
                  disabled={busy}
                  value={adapter}
                  onChange={(event) => {
                    setAdapter(event.target.value);
                    setDetail(undefined);
                  }}
                >
                  <option value="">Select adapter</option>
                  {adapters.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.id} ({item.category})
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="button"
                disabled={busy || !adapter}
                onClick={() =>
                  void run(async (signal) => {
                    setDetail(undefined);
                    const result = await api<Detail>(
                      scoped + '/adapters/' + encodeURIComponent(adapter),
                      'GET',
                      undefined,
                      undefined,
                      undefined,
                      signal,
                    );
                    if (!signal.aborted) setDetail(result);
                  })
                }
              >
                Read adapter health evidence
              </Button>
              {detail && (
                <p>
                  Adapter: {adapterStage(detail)} · health {detail.health} ·{' '}
                  {detail.observation?.mode ?? 'no observation'}. Fixture evidence is not live
                  verification.
                </p>
              )}
              <Button type="button" variant="outlined" onClick={() => navigate('Adapters')}>
                Manage bindings and run approved adapter probe
              </Button>
            </>
          )}
          <OnboardingAdapterBinding api={api} path={scoped} />
          <SetupReview api={api} path={scoped + '/setup/review'} />
          <Button
            type="button"
            variant="outlined"
            disabled={busy}
            onClick={() =>
              void run(async (signal) => {
                const manifest = await api<unknown>(
                  scoped + '/setup/manifest',
                  'GET',
                  undefined,
                  undefined,
                  undefined,
                  signal,
                );
                if (!signal.aborted)
                  download(
                    projectId + '-' + tenantId + '-' + environment + '.starter.json',
                    manifest,
                  );
              })
            }
          >
            Export approved platform and SDK setup manifest
          </Button>
          <p>
            Export requires separate approval of the current SDK setup and native platform. It does
            not deploy values.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {observed && (
        <p>Miner inventory observed at {observed}. Refresh before relying on this result.</p>
      )}
      <ul className="rows">
        {areas.map((id) => {
          const state = readiness(id, drafts, inventory);
          return (
            <li key={id}>
              <div>
                <strong>
                  {domains[id].title} — {state.stage}
                </strong>
                <p>{state.detail}</p>
              </div>
              <Button type="button" variant="outlined" onClick={() => navigate(dashboard[id])}>
                Open {dashboard[id]}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
