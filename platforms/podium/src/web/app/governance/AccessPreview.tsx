import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Preview = {
  role: string;
  project: string;
  tenant: string;
  environment: string;
  checks: { label: string; allowed: boolean }[];
};

export function AccessPreview({
  api,
  projectId,
  tenantId,
  environment,
}: {
  api: ReturnType<typeof consoleApi>;
  projectId?: string;
  tenantId?: string;
  environment: string;
}) {
  const ready = Boolean(projectId && tenantId && environment && environment !== 'shared');
  const [result, setResult] = useState<Preview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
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
          if (!ready || !projectId || !tenantId || busy) return;
          setBusy(true);
          setResult(undefined);
          setError('');
          try {
            const query = new URLSearchParams({
              project: projectId,
              tenant: tenantId,
              environment,
            });
            setResult(await api<Preview>('/access-preview?' + query.toString()));
          } catch (error) {
            setError(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <p className="scope-banner">
            Evaluating the project, tenant and environment selected above.
          </p>
          {!ready && (
            <p role="status">Select a tenant and a runtime environment in Workspace context.</p>
          )}
          <Button type="submit" disabled={!ready}>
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
          <table className="data-table">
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
