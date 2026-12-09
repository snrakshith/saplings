import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../../api.js';

type Binding = {
  id: string;
  organizationId: string;
  environments: string[];
  active: boolean;
  revision: number;
};
export function OrganizationProjectBindings({
  api,
  organizationId,
  ceilings,
  onChanged,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  ceilings: Record<string, string[]>;
  onChanged: () => void;
}) {
  const path = '/platform-organizations/' + encodeURIComponent(organizationId) + '/admin';
  const [rows, setRows] = useState<Binding[]>();
  const [projectId, setProjectId] = useState('');
  const [scopes, setScopes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const chosen = rows?.find((row) => row.id === projectId);
  const eligible = Object.keys(ceilings).filter((project) => ceilings[project]!.includes('shared'));
  async function load() {
    const result = await api<{ items: Binding[] }>(path, 'POST', {
      action: 'project-binding-list',
    });
    setRows(result.items);
    return result.items;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function save(active: boolean) {
    if (
      !window.confirm(
        active
          ? 'Enable or update this project binding?'
          : 'Disable project access for organization members and service accounts?',
      )
    )
      return;
    await run(async () => {
      await api(path, 'POST', {
        action: 'project-binding-set',
        projectId,
        active,
        environments: scopes,
        revision: chosen?.revision ?? 0,
      });
      await load();
      setNotice('Project binding saved. Refresh the workspace to use the new access scope.');
      onChanged();
    });
  }
  return (
    <section className="panel" aria-label="Organization project bindings">
      <h4>Organization project bindings</h4>
      <p>
        Host-approved projects only. Disabling a binding removes human and machine access without
        deleting project data or transferring ownership. Fresh MFA is required for changes.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <fieldset disabled={busy}>
        <Button
          type="button"
          onClick={() =>
            void run(async () => {
              await load();
              setProjectId('');
              setScopes([]);
            })
          }
        >
          Load project bindings
        </Button>
        {rows && (
          <>
            <label className="field">
              Host-approved project
              <select
                value={projectId}
                onChange={(event) => {
                  const id = event.target.value;
                  setProjectId(id);
                  setScopes(
                    (rows.find((row) => row.id === id)?.environments ?? ceilings[id] ?? []).filter(
                      (scope) => ceilings[id]?.includes(scope),
                    ),
                  );
                }}
              >
                <option value="">Select project</option>
                {eligible.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            {projectId && (
              <>
                <p>
                  {chosen ? (chosen.active ? 'Active' : 'Disabled') : 'Not bound'} · revision{' '}
                  {chosen?.revision ?? 0}
                </p>
                <fieldset>
                  <legend>Environment scope</legend>
                  {ceilings[projectId]?.map((scope) => (
                    <label key={scope}>
                      <input
                        type="checkbox"
                        checked={scopes.includes(scope)}
                        onChange={(event) =>
                          setScopes((old) =>
                            event.target.checked
                              ? [...old, scope]
                              : old.filter((value) => value !== scope),
                          )
                        }
                      />
                      {scope}
                    </label>
                  ))}
                </fieldset>
                <Button type="button" disabled={!scopes.length} onClick={() => void save(true)}>
                  Save active binding
                </Button>
                {chosen?.active && (
                  <Button type="button" disabled={!scopes.length} onClick={() => void save(false)}>
                    Disable binding
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </fieldset>
    </section>
  );
}
