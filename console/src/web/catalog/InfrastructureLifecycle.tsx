import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { environmentProfile, type DeploymentRecord } from '@saplings/infra';
import { type consoleApi, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

export function InfrastructureLifecycle({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [project, setProject] = useState('');
  const [namespace, setNamespace] = useState('');
  const [name, setName] = useState('');
  const [environment, setEnvironment] = useState('staging');
  const [image, setImage] = useState('');
  const [secret, setSecret] = useState('');
  const [record, setRecord] = useState<DeploymentRecord>();
  const [status, setStatus] = useState('');
  const [lastDrift, setLastDrift] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = [project, namespace, name].every((value) => /^[a-z0-9][a-z0-9-]*$/.test(value));
  const path =
    '/projects/' + project + '/infrastructure/' + environment + '/' + namespace + '/' + name;
  function reset() {
    setRecord(undefined);
    setStatus('');
    setLastDrift('');
    setError('');
  }
  async function run(action: string) {
    setBusy(true);
    setError('');
    try {
      if (action === 'inspect') {
        const result = await api<{
          configured: boolean;
          record: DeploymentRecord | null;
          drifted?: boolean;
          observationUnavailable?: boolean;
          lastDriftObservation?: { observedAt: string; observation: { status: string } };
        }>(path);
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
      <FormError error={error} />
      <p role="status">{status}</p>
      {lastDrift && <p>Latest scheduled observation: {lastDrift}</p>}
      {record && (
        <p>
          Revision {record.revision} · {record.status} · {record.workload.image}
        </p>
      )}
      <Button type="button" disabled={busy || !valid} onClick={() => void run('inspect')}>
        Inspect target
      </Button>{' '}
      <Button type="button" disabled={busy || !valid || !image} onClick={() => void run('propose')}>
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
          ] as const
        ).map((action) => {
          const eligible =
            (action === 'approve' && record.status === 'proposed') ||
            (action === 'execute' && record.status === 'approved') ||
            (action === 'cancel' && ['approved', 'proposed'].includes(record.status)) ||
            (action === 'reconcile' && record.status === 'uncertain') ||
            (action === 'remediate' && record.status === 'deployed') ||
            (action === 'recover-previous' &&
              record.status === 'uncertain' &&
              Boolean(record.lastDeployed)) ||
            (action === 'rollback' &&
              record.status === 'deployed' &&
              Boolean(record.previousDeployed));
          return (
            <Button
              key={action}
              type="button"
              disabled={busy || !eligible}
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
