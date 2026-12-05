import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { environments } from '../../environments.js';
import { type consoleApi, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

type Preview = {
  role: string;
  project: string;
  tenant: string;
  environment: string;
  checks: { label: string; allowed: boolean }[];
};

export function AccessPreview({
  api,
  projects,
  operator,
}: {
  api: ReturnType<typeof consoleApi>;
  projects: ProjectSummary[];
  operator: ConsoleSession;
}) {
  const [selection, setSelection] = useState('');
  const [environment, setEnvironment] = useState('');
  const [result, setResult] = useState<Preview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = [...environments, 'default'].filter(
    (item) => !operator.environments || operator.environments.includes(item),
  );
  return (
    <section className="panel">
      <h1>Access policy preview</h1>
      <p>
        Evaluate your current console grant using the server policy. This does not grant access,
        verify runtime credentials, or execute any operation.
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!selection || !environment || busy) return;
          setBusy(true);
          setResult(undefined);
          setError('');
          try {
            const [project, tenant] = JSON.parse(selection) as [string, string];
            const query = new URLSearchParams({ project, tenant, environment });
            setResult(await api<Preview>('/access-preview?' + query.toString()));
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Project and tenant
            <select
              required
              value={selection}
              onChange={(event) => {
                setSelection(event.target.value);
                setResult(undefined);
              }}
            >
              <option value="">Choose a tenant</option>
              {projects.flatMap((project) =>
                project.tenants.map((tenant) => (
                  <option
                    key={JSON.stringify([project.id, tenant.id])}
                    value={JSON.stringify([project.id, tenant.id])}
                  >
                    {project.name} / {tenant.name}
                  </option>
                )),
              )}
            </select>
          </label>
          <label className="field">
            Policy environment
            <select
              required
              value={environment}
              onChange={(event) => {
                setEnvironment(event.target.value);
                setResult(undefined);
              }}
            >
              <option value="">Choose an environment</option>
              {allowed.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={!selection || !environment}>
            Evaluate current grant
          </Button>
        </fieldset>
      </form>
      <FormError error={error} />
      {result && (
        <>
          <p role="status">
            {result.role} · {result.project}/{result.tenant} · {result.environment}
          </p>
          <table>
            <thead>
              <tr>
                <th>Operation</th>
                <th>Console policy</th>
              </tr>
            </thead>
            <tbody>
              {result.checks.map((check) => (
                <tr key={check.label}>
                  <td>{check.label}</td>
                  <td>{check.allowed ? 'Allowed by console policy' : 'Denied'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
