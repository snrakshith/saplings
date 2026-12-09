import { useState } from 'react';
import type { ConsoleSession, ProjectSummary } from '../../../contracts.js';
import { environments } from '../../../environments.js';
import { type consoleApi, tenantPath } from '../../api.js';

type Row = {
  project: string;
  tenant: string;
  name: string;
  environment: string;
  draft: string;
  runtime: string;
  mode: string;
  revision: number | null;
};
type Status = {
  configured: boolean;
  mode: 'mock' | 'live' | null;
  record: { status: string; revision: number } | null;
};
export function RuntimeDirectory({
  projects,
  api,
  operator,
  open,
}: {
  projects: ProjectSummary[];
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  open: (p: string, t?: string) => void;
}) {
  const allowed = environments.filter(
    (e) => operator.role === 'admin' || !operator.environments || operator.environments.includes(e),
  );
  const [env, setEnv] = useState<string>(allowed[0] ?? ''),
    [rows, setRows] = useState<Row[] | null>(null),
    [busy, setBusy] = useState(false),
    [offset, setOffset] = useState(0);
  const items = projects.flatMap((p) =>
    p.tenants.map((t) => ({ project: p.id, tenant: t.id, name: t.name })),
  );
  async function load(next: number) {
    if (!allowed.includes(env as (typeof allowed)[number])) return;
    setBusy(true);
    setRows(null);
    setOffset(next);
    const page = items.slice(next, next + 20);
    try {
      const results: Row[] = [];
      for (let i = 0; i < page.length; i += 4) {
        results.push(
          ...(await Promise.all(
            page.slice(i, i + 4).map(async (t) => {
              const path = tenantPath(t.project, t.tenant);
              const base = { ...t, environment: env };
              const [draft, runtime] = await Promise.allSettled([
                api<{ revision: number }>(path),
                api<Status>(path + '/environments/' + encodeURIComponent(env) + '/runtime-tenant'),
              ]);
              return {
                ...base,
                draft:
                  draft.status === 'fulfilled'
                    ? 'Draft revision ' + draft.value.revision
                    : 'Unknown draft',
                runtime:
                  runtime.status === 'rejected'
                    ? 'Unknown / unavailable'
                    : !runtime.value.configured
                      ? 'Not configured'
                      : (runtime.value.record?.status ?? 'Not provisioned'),
                mode: runtime.status === 'fulfilled' ? (runtime.value.mode ?? '—') : '—',
                revision:
                  runtime.status === 'fulfilled' ? (runtime.value.record?.revision ?? null) : null,
              };
            }),
          )),
        );
      }
      setRows(results);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Runtime tenant directory">
      <h2>Runtime tenant directory</h2>
      <p>
        Draft configuration and observed runtime state are separate. Mock is never live evidence.
      </p>
      <label className="field">
        Runtime directory environment
        <select
          value={env}
          disabled={busy}
          onChange={(e) => {
            setEnv(e.target.value);
            setRows(null);
            setOffset(0);
          }}
        >
          {allowed.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
      </label>
      <button type="button" disabled={busy || !env} onClick={() => void load(0)}>
        Load runtime directory
      </button>
      {busy && <p role="status">Loading bounded tenant status page…</p>}
      {rows && rows.length === 0 && <p>No accessible tenants.</p>}
      {rows && rows.length > 0 && (
        <>
          <table>
            <caption>Observed runtime status by tenant</caption>
            <thead>
              <tr>
                <th>Project / tenant</th>
                <th>Environment</th>
                <th>Draft</th>
                <th>Runtime</th>
                <th>Mode</th>
                <th>Revision</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.project + '/' + r.tenant}>
                  <td>
                    <button type="button" onClick={() => open(r.project, r.tenant)}>
                      {r.project} / {r.name}
                    </button>
                  </td>
                  <td>{r.environment}</td>
                  <td>{r.draft}</td>
                  <td>{r.runtime}</td>
                  <td>{r.mode}</td>
                  <td>{r.revision ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            disabled={busy || offset === 0}
            onClick={() => void load(Math.max(0, offset - 20))}
          >
            Previous runtime page
          </button>
          <button
            type="button"
            disabled={busy || offset + 20 >= items.length}
            onClick={() => void load(offset + 20)}
          >
            Next runtime page
          </button>
        </>
      )}
    </section>
  );
}
