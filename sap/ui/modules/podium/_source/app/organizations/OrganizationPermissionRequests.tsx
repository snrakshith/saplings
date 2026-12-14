import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';

const permissions = [
  'catalog:read',
  'catalog:write',
  'catalog:archive',
  'releases:read',
  'releases:write',
  'releases:publish',
  'applications:read',
  'applications:write',
];
type Request = {
  id: string;
  projectId: string;
  requester: string;
  permission: string;
  reason: string;
  status: string;
  revision: number;
  expiresAt: number;
};
export function OrganizationPermissionRequests({
  api,
  organizationId,
  admin,
  projects,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  admin: boolean;
  projects: ProjectSummary[];
}) {
  const path = '/platform-organizations/' + encodeURIComponent(organizationId) + '/admin';
  const [items, setItems] = useState<Request[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [projectId, setProjectId] = useState('');
  const [permission, setPermission] = useState(permissions[0]!);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load(after?: string) {
    const page = await api<{ items: Request[]; next: string | null }>(path, 'POST', {
      action: 'project-permission-list',
      ...(after && { after }),
    });
    setItems(page.items);
    setNext(page.next);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  const mutate = (op: Record<string, unknown>) =>
    run(async () => {
      await api(path, 'POST', op);
      await load();
    });
  return (
    <section className="panel" aria-label="Temporary project permissions">
      <h5>Temporary project resource permissions</h5>
      <p>
        Independent approval grants the selected project permission for up to eight hours, within
        existing host role and environment limits. Explicit denies still apply. Ownership or binding
        changes invalidate approval.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <Button type="button" onClick={() => void run(() => load())}>
          Load permission requests
        </Button>
        {!admin && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void mutate({
                action: 'project-permission-request',
                projectId,
                permission,
                reason: reason.trim(),
              });
            }}
          >
            <label className="field">
              Project
              <select
                required
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                <option value="">Select project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Permission{' '}
              <select value={permission} onChange={(event) => setPermission(event.target.value)}>
                {permissions.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Justification{' '}
              <textarea
                required
                maxLength={200}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <Button type="submit" disabled={!projectId || !reason.trim()}>
              Request temporary permission
            </Button>
          </form>
        )}
        {items.map((item) => (
          <section key={item.id}>
            <p>
              {item.projectId} · {item.permission} · {item.requester} · {item.status}
            </p>
            <p>
              {item.reason} · expires {new Date(item.expiresAt).toLocaleString()}
            </p>
            {admin && item.status === 'pending' && (
              <>
                <Button
                  type="button"
                  onClick={() =>
                    void mutate({
                      action: 'project-permission-approve',
                      requestId: item.id,
                      revision: item.revision,
                    })
                  }
                >
                  Approve permission
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    void mutate({
                      action: 'project-permission-deny',
                      requestId: item.id,
                      revision: item.revision,
                    })
                  }
                >
                  Deny permission
                </Button>
              </>
            )}
            {['pending', 'approved'].includes(item.status) && (
              <Button
                type="button"
                onClick={() =>
                  void mutate({
                    action: 'project-permission-revoke',
                    requestId: item.id,
                    revision: item.revision,
                  })
                }
              >
                Cancel or revoke permission
              </Button>
            )}
          </section>
        ))}
        {next && (
          <Button type="button" onClick={() => void run(() => load(next))}>
            Next permission requests
          </Button>
        )}
      </fieldset>
    </section>
  );
}
