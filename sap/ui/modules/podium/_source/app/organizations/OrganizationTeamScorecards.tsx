import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type { ProjectSummary } from '../../../contracts.js';
import { message, type consoleApi } from '../../api.js';

type Summary = {
  organizationId: string;
  projectId: string;
  team: { id: string; name: string };
  ownershipRevision: number;
  commit: string;
  environment: string;
  generatedAt: number;
  status: string;
  policyRevision: number | null;
  inventory: { active: number; archived: number };
  counts: Record<string, number>;
};
export function OrganizationTeamScorecards({
  api,
  organizationId,
  projects,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  projects: ProjectSummary[];
}) {
  const [environment, setEnvironment] = useState('staging');
  const [commits, setCommits] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Summary[]>([]);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = projects.filter((project) => commits[project.id]?.trim());
  const valid =
    selected.length > 0 &&
    selected.length <= 10 &&
    selected.every((project) => /^[a-f0-9]{40}$/.test(commits[project.id]!.trim()));
  const groups = new Map<string, Summary[]>();
  for (const item of results) {
    if (!projects.some((project) => project.id === item.projectId)) continue;
    groups.set(item.team.id, [...(groups.get(item.team.id) ?? []), item]);
  }
  function reset() {
    setResults([]);
    setUnavailable([]);
    setError('');
  }
  async function load() {
    if (!valid || busy) return;
    reset();
    setBusy(true);
    try {
      const next: Summary[] = [],
        denied: string[] = [];
      for (const project of selected) {
        try {
          const query = new URLSearchParams({ commit: commits[project.id]!.trim() });
          const value = await api<Summary>(
            '/projects/' +
              encodeURIComponent(project.id) +
              '/scorecards/' +
              environment +
              '/team-report?' +
              query,
          );
          if (
            value.organizationId !== organizationId ||
            value.projectId !== project.id ||
            value.environment !== environment ||
            value.commit !== commits[project.id]!.trim()
          )
            throw Error('Unexpected scorecard scope');
          next.push(value);
        } catch {
          denied.push(project.id);
        }
      }
      setResults(next);
      setUnavailable(denied);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Team scorecards">
      <h5>Team scorecards and ownership</h5>
      <p>
        Compare selected project evidence attributed to the current accountable team. Enter exact
        commits for up to ten projects. Missing, stale or inaccessible evidence is not a passing
        result.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Environment{' '}
            <select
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
          {projects.map((project) => (
            <label key={project.id} className="field">
              {project.name} — commit (optional)
              <input
                maxLength={40}
                value={commits[project.id] ?? ''}
                onChange={(event) => {
                  setCommits((old) => ({ ...old, [project.id]: event.target.value }));
                  reset();
                }}
              />
            </label>
          ))}
          <Button type="submit" disabled={!valid}>
            Load team scorecards
          </Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {unavailable.length > 0 && (
        <p role="status">
          {unavailable.length} selected project(s) unavailable or outside the required scope;
          excluded from totals.
        </p>
      )}
      {[...groups.entries()].map(([teamId, items]) => (
        <section key={teamId}>
          <h6>
            {items[0]!.team.name} — {items.length} reported project(s)
          </h6>
          <p>
            Current project inventory: {items.reduce((sum, item) => sum + item.inventory.active, 0)}{' '}
            active · {items.reduce((sum, item) => sum + item.inventory.archived, 0)} archived.
          </p>
          <p>
            Evidence checks:{' '}
            {['passed', 'failed', 'unknown', 'stale', 'missing', 'untrusted', 'excepted']
              .map(
                (status) =>
                  status + ' ' + items.reduce((sum, item) => sum + (item.counts[status] ?? 0), 0),
              )
              .join(' · ')}
          </p>
          <ul>
            {items.map((item) => (
              <li key={item.projectId}>
                {item.projectId} · {item.status} · {item.commit.slice(0, 12)} · policy{' '}
                {item.policyRevision ?? 'unavailable'} · owner revision {item.ownershipRevision} ·
                generated {new Date(item.generatedAt).toLocaleString()}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
