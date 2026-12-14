import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../../contracts.js';
import { tenantPath, message, type consoleApi } from '../../api.js';
import { FindingHistory } from '../../services/operations/FindingHistory.js';
import { TicketTransitions } from '../../services/support/TicketTransitions.js';

type Snapshot = { items?: Record<string, unknown>[]; canWrite?: boolean; next?: string };
/** Uses the canonical tenant operations endpoints; never copies runtime status into the scanner inventory. */
export function RuntimeSecurityWorkspace({
  api,
  projectId,
  environment,
  selectedTenantId,
  fixedScope = false,
}: {
  api: ReturnType<typeof consoleApi>;
  projectId: string;
  environment: string;
  selectedTenantId?: string;
  fixedScope?: boolean;
}) {
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [localTenant, setTenant] = useState('');
  const tenant = fixedScope ? (selectedTenantId ?? '') : localTenant;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <section className="feature-form">
      <h3>Tenant runtime security remediation</h3>
      <p>
        Live runtime findings use the existing application operator permissions. Runtime status and
        project scanner evidence are separate records.
      </p>
      {fixedScope ? (
        <p className="scope-banner">
          {tenant
            ? 'Using the selected workspace tenant.'
            : 'Select a tenant in Workspace context to inspect runtime findings.'}
        </p>
      ) : (
        <>
          <Button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              setTenant('');
              setTenants([]);
              try {
                const projects = await api<ProjectSummary[]>('/projects');
                setTenants(projects.find((p) => p.id === projectId)?.tenants ?? []);
              } catch (cause) {
                setError(message(cause));
              } finally {
                setBusy(false);
              }
            }}
          >
            Load project tenants
          </Button>
          {error && <p role="alert">{error}</p>}
          <label className="field">
            Runtime tenant
            <select disabled={busy} value={tenant} onChange={(e) => setTenant(e.target.value)}>
              <option value="">Select a tenant</option>
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {tenant && (
        <RuntimeFindingControls
          key={projectId + ':' + tenant + ':' + environment}
          api={api}
          path={tenantPath(projectId, tenant)}
          environment={environment}
        />
      )}
    </section>
  );
}
function RuntimeFindingControls({
  api,
  path,
  environment,
}: {
  api: ReturnType<typeof consoleApi>;
  path: string;
  environment: string;
}) {
  const [input, setInput] = useState('');
  const [token, setToken] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const request = <T,>(endpoint: string, body?: unknown) =>
    api<T>(
      path + '/services' + endpoint,
      body === undefined ? 'GET' : 'POST',
      body,
      token,
      environment,
    );
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function load(before?: string) {
    setSnapshot(undefined);
    setSnapshot(
      await request<Snapshot>(
        '/operations/security-findings' + (before ? '?before=' + encodeURIComponent(before) : ''),
      ),
    );
  }
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSnapshot(undefined);
          setError('');
          setToken(input.trim());
          setInput('');
          setGeneration((value) => value + 1);
        }}
      >
        <fieldset disabled={busy}>
          <legend>Runtime authorization · {environment}</legend>
          <label className="field">
            Application operator token
            <input
              type="password"
              required
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          <Button type="submit">Connect runtime</Button>
          {token && (
            <Button
              type="button"
              onClick={() => {
                setToken('');
                setSnapshot(undefined);
                setError('');
                setGeneration((value) => value + 1);
              }}
            >
              Disconnect
            </Button>
          )}
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {token && (
        <Button disabled={busy} type="button" onClick={() => void run(() => load())}>
          Load runtime findings
        </Button>
      )}
      {snapshot && (
        <>
          <table>
            <caption>Runtime finding inventory</caption>
            <thead>
              <tr>
                <th>Finding</th>
                <th>Recorded status</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot.items ?? []).map((row) => (
                <tr key={String(row.id)}>
                  <td>{String(row.title ?? row.id)}</td>
                  <td>{String(row.status ?? 'unknown')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {snapshot.next && (
            <Button
              disabled={busy}
              type="button"
              onClick={() => void run(() => load(snapshot.next))}
            >
              Next runtime page
            </Button>
          )}
          <FindingHistory key={generation} request={request} rows={snapshot.items ?? []} />
          {snapshot.canWrite && (
            <TicketTransitions
              findings
              rows={snapshot.items ?? []}
              busy={busy}
              save={(input) =>
                void run(async () => {
                  await request('/operations/security-findings', input);
                  await load();
                })
              }
            />
          )}
        </>
      )}
    </>
  );
}
