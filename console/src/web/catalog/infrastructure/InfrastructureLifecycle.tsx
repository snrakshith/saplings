import { AwsDependencyInventory } from './AwsDependencyInventory.js';
import { InfrastructureDiagnostics } from './InfrastructureDiagnostics.js';
import { InfrastructureOperations } from './InfrastructureOperations.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { environmentProfile, type DeploymentRecord } from '@saplings/infra';
import { type consoleApi, message } from '../../api.js';
import { InfrastructureGovernance } from './InfrastructureGovernance.js';
import { FormError } from '../../forms/FormError.js';

import type { ConsoleSession } from '../../../contracts.js';

export function InfrastructureLifecycle({
  api,
  operator,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
}) {
  const [project, setProject] = useState('');
  const [namespace, setNamespace] = useState('');
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState('staging');
  const [image, setImage] = useState('');
  const [releaseId, setReleaseId] = useState('');
  const [sourceDigest, setSourceDigest] = useState('');
  const [secret, setSecret] = useState('');
  const [record, setRecord] = useState<DeploymentRecord>();
  const [status, setStatus] = useState('');
  const [lastDrift, setLastDrift] = useState('');
  const [secretSync, setSecretSync] = useState<{
    configured: boolean;
    available?: boolean;
    checkedAt?: string;
    observation?: string;
    generation?: number | null;
    observedGeneration?: number | null;
    conditions?: { type: string; status: string; lastTransitionAt: string | null }[];
  }>();
  const [error, setError] = useState('');
  const [configured, setConfigured] = useState(false);
  const [canFence, setCanFence] = useState(false);
  const canPropose = operator.role === 'admin' || operator.role === 'editor';
  const canOperate = operator.role === 'admin' || operator.role === 'operator';
  const [busy, setBusy] = useState(false);
  const valid = [project, namespace, name].every((value) => /^[a-z0-9][a-z0-9-]*$/.test(value));
  const path =
    '/projects/' + project + '/infrastructure/' + environment + '/' + namespace + '/' + name;
  function reset() {
    setReleaseId('');
    setSourceDigest('');
    setConfigured(false);
    setCanFence(false);
    setRecord(undefined);
    setStatus('');
    setLastDrift('');
    setSecretSync(undefined);
    setError('');
  }
  async function run(action: string) {
    setBusy(true);
    setError('');
    try {
      if (action === 'inspect') {
        const result = await api<{
          configured: boolean;
          secretSync?: NonNullable<typeof secretSync>;
          canFence?: boolean;
          record: DeploymentRecord | null;
          drifted?: boolean;
          observationUnavailable?: boolean;
          lastDriftObservation?: { observedAt: string; observation: { status: string } };
        }>(path);
        setConfigured(result.configured);
        setSecretSync(result.secretSync);
        setCanFence(Boolean(result.canFence));
        setRecord(result.record ?? undefined);
        const observed = result.lastDriftObservation;
        setLastDrift(observed ? observed.observation.status + ' at ' + observed.observedAt : '');
        setStatus(
          !result.configured
            ? 'Execution disabled on this host.'
            : result.observationUnavailable
              ? 'Live observation unavailable.'
              : result.drifted
                ? 'Drift detected.'
                : 'Target status loaded.',
        );
      } else {
        const next = await api<DeploymentRecord>(
          path + '/' + action,
          'POST',
          action === 'propose'
            ? {
                ...(releaseId && sourceDigest && { artifact: { releaseId, sourceDigest, image } }),
                workload: {
                  name,
                  namespace,
                  environment,
                  image,
                  port: 3000,
                  healthPath: '/health',
                  replicas: environmentProfile(
                    environment as DeploymentRecord['target']['environment'],
                  ).replicas,
                  restrictIngress: true,
                  ...(secret && { existingSecret: secret, infisicalReload: true }),
                },
              }
            : { revision: record?.revision },
        );
        setCanFence(false);
        setSecretSync(undefined);
        setRecord(next);
        setLastDrift('');
        setStatus('Deployment state: ' + next.status);
      }
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Infrastructure deployment lifecycle</h2>
      <p>Execution requires trusted server bindings and independent operator approval.</p>
      {operator.role === 'admin' && <AwsDependencyInventory key={operator.id} api={api} />}
      <label className="field">
        Project key
        <input
          disabled={busy}
          value={project}
          onChange={(event) => {
            setProject(event.target.value);
            reset();
          }}
        />
      </label>
      <label className="field">
        Environment
        <select
          disabled={busy}
          value={environment}
          onChange={(event) => {
            setEnvironment(event.target.value);
            reset();
          }}
        >
          <option value="development">Development</option>
          <option value="staging">Staging</option>
          <option value="production">Production</option>
        </select>
      </label>
      <label className="field">
        Namespace
        <input
          disabled={busy}
          value={namespace}
          onChange={(event) => {
            setNamespace(event.target.value);
            reset();
          }}
        />
      </label>
      <label className="field">
        Workload name
        <input
          disabled={busy}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            reset();
          }}
        />
      </label>
      <label className="field">
        Immutable image digest
        <input disabled={busy} value={image} onChange={(event) => setImage(event.target.value)} />
      </label>
      <label className="field">
        Infisical-managed Kubernetes Secret name (optional)
        <input disabled={busy} value={secret} onChange={(event) => setSecret(event.target.value)} />
      </label>
      <label className="field">
        Published software release ID
        <input disabled={busy} value={releaseId} onChange={(e) => setReleaseId(e.target.value)} />
      </label>
      <label className="field">
        Release source digest
        <input
          disabled={busy}
          value={sourceDigest}
          onChange={(e) => setSourceDigest(e.target.value)}
        />
      </label>
      {valid && (
        <InfrastructureGovernance
          key={path}
          api={api}
          path={path}
          canPropose={canPropose}
          canOperate={canOperate}
        />
      )}
      <FormError error={error} />
      <p role="status">{status}</p>
      {lastDrift && <p>Latest scheduled observation: {lastDrift}</p>}
      {secretSync !== undefined && (
        <details>
          <summary>Infisical synchronization evidence</summary>
          <p>
            Only host-bound controller conditions are shown; synchronization does not prove upstream
            credential rotation.
          </p>
          <p role="status">
            {!secretSync.configured
              ? 'Not configured'
              : !secretSync.available
                ? 'Observation unavailable'
                : (secretSync.observation ?? 'Generation unknown')}{' '}
            · checked {secretSync.checkedAt ?? 'not reported'}
          </p>
          {secretSync.available && (
            <>
              <p>
                Desired generation {secretSync.generation ?? 'unknown'} · observed{' '}
                {secretSync.observedGeneration ?? 'unknown'}
              </p>
              <table>
                <caption>Controller conditions (not secret values)</caption>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>State</th>
                    <th>Last transition</th>
                  </tr>
                </thead>
                <tbody>
                  {secretSync.conditions?.map((c, i) => (
                    <tr key={c.type + ':' + i}>
                      <td>{c.type}</td>
                      <td>{c.status}</td>
                      <td>{c.lastTransitionAt ?? 'Unknown'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </details>
      )}
      {valid && (
        <InfrastructureOperations
          key={path + ':' + operator.id}
          api={api}
          path={path}
          canOperate={canOperate}
        />
      )}
      {valid && (
        <InfrastructureDiagnostics
          key={path + ':' + operator.id + ':' + (record?.revision ?? 0)}
          api={api}
          path={path}
          revision={record?.revision}
          expectedImage={record?.lastDeployed?.image}
        />
      )}
      {record && (
        <>
          <p>
            Revision {record.revision} · {record.status} · Requested by {record.requestedBy}
          </p>
          {record.approvedBy && <p>Approved by {record.approvedBy}</p>}
          {record.bindingIdentity && (
            <p>
              Target binding <code>{record.bindingIdentity}</code>
            </p>
          )}
          <table>
            <caption>Workload at revision {record.revision}</caption>
            <thead>
              <tr>
                <th>Field</th>
                <th>Last deployed</th>
                <th>This revision</th>
              </tr>
            </thead>
            <tbody>
              {(
                Object.keys({
                  ...record.lastDeployed,
                  ...record.workload,
                }) as (keyof DeploymentRecord['workload'])[]
              ).map((field) => {
                const previous = record.lastDeployed?.[field];
                const next = record.workload[field];
                return (
                  <tr key={field}>
                    <th scope="row">{field}</th>
                    <td>{String(previous ?? '—')}</td>
                    <td>
                      {previous === next ? (
                        String(next ?? '—')
                      ) : (
                        <strong>{String(next ?? 'Removed')} (changed)</strong>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <Button type="button" disabled={busy || !valid} onClick={() => void run('inspect')}>
        Inspect target
      </Button>{' '}
      <Button
        type="button"
        disabled={
          busy ||
          !configured ||
          !canPropose ||
          !valid ||
          !image ||
          Boolean(record && !['cancelled', 'deployed'].includes(record.status))
        }
        onClick={() => void run('propose')}
      >
        Propose deployment
      </Button>{' '}
      {record &&
        (
          [
            'approve',
            'execute',
            'cancel',
            'reconcile',
            'rollback',
            'remediate',
            'recover-previous',
            'recover-interrupted',
          ] as const
        ).map((action) => {
          const eligible =
            (action === 'approve' &&
              canOperate &&
              operator.id !== record.requestedBy &&
              record.status === 'proposed') ||
            (action === 'execute' && canOperate && record.status === 'approved') ||
            (action === 'cancel' &&
              canPropose &&
              operator.id === record.requestedBy &&
              ['approved', 'proposed'].includes(record.status)) ||
            (action === 'reconcile' && canOperate && record.status === 'uncertain') ||
            (action === 'remediate' && canPropose && record.status === 'deployed') ||
            (action === 'recover-interrupted' &&
              canOperate &&
              canFence &&
              record.status === 'applying') ||
            (action === 'recover-previous' &&
              canOperate &&
              record.status === 'uncertain' &&
              Boolean(record.lastDeployed)) ||
            (action === 'rollback' &&
              canPropose &&
              record.status === 'deployed' &&
              Boolean(record.previousDeployed));
          return (
            <Button
              key={action}
              type="button"
              disabled={busy || !configured || !eligible}
              onClick={() => {
                if (
                  action !== 'execute' ||
                  window.confirm('Execute this approved deployment on the configured target?')
                )
                  void run(action);
              }}
            >
              {action}
            </Button>
          );
        })}
    </section>
  );
}
