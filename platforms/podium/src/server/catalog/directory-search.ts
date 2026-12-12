import type {
  DirectorySearchKind,
  DirectorySearchPage,
  DirectorySearchResult,
} from '../../directory-search.js';
import type { ProjectSummary } from '../../contracts.js';
import type { CatalogRepository, TeamRepository } from './catalog-team-repositories.js';
import type { ApplicationLifecycle } from '../applications/application-lifecycle.js';
import { InputError } from '../input.js';
import type { NativeTeamPage } from '../middleware/native-resource-policy.js';
import {
  operatorMayAccess,
  scopeForProject,
  type ConsoleGrant,
} from '../middleware/operator-policy.js';

type Source = {
  projects(): ProjectSummary[] | Promise<ProjectSummary[]>;
  catalogComponents: Pick<CatalogRepository, 'list'>;
  developerTeams: Pick<TeamRepository, 'list'>;
  applications: Pick<ApplicationLifecycle, 'search'>;
};
const kinds = ['project', 'tenant', 'team', 'component', 'application'] as const;
const key = /^[a-z0-9][a-z0-9-]{0,63}$/;
type Cursor = { q: string; kind: DirectorySearchKind; project: string; after: string };

function cursor(value: unknown, q: string, kind: DirectorySearchKind): Cursor | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new InputError('Invalid search cursor.');
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Cursor;
    if (
      !parsed ||
      Object.keys(parsed).length !== 4 ||
      parsed.q !== q ||
      parsed.kind !== kind ||
      typeof parsed.project !== 'string' ||
      !key.test(parsed.project) ||
      typeof parsed.after !== 'string' ||
      (parsed.after &&
        !(kind === 'component'
          ? /^\d{1,15}:\d{1,15}$/.test(parsed.after)
          : key.test(parsed.after))) ||
      (kind === 'project' && parsed.after)
    )
      throw Error('invalid');
    return parsed;
  } catch {
    throw new InputError('Invalid search cursor.');
  }
}

/** Search only authorized source rows, checking the ordinary route and team policy on every page. */
export async function searchConsoleDirectory(
  source: Source,
  actor: ConsoleGrant,
  input: Record<string, unknown>,
  nativeAllowed: (method: string, path: string) => Promise<boolean> = async () => true,
  nativeTeams?: {
    enabled: boolean;
    search(project: string, search: string, after: string): Promise<NativeTeamPage>;
  },
): Promise<DirectorySearchPage> {
  if (
    Object.keys(input).some((field) => !['q', 'kind', 'cursor'].includes(field)) ||
    typeof input.q !== 'string' ||
    !input.q.trim() ||
    input.q.length > 100 ||
    !kinds.includes(input.kind as DirectorySearchKind)
  )
    throw new InputError('Provide a search term and directory category.');
  const q = input.q.trim().toLowerCase();
  const kind = input.kind as DirectorySearchKind;
  const start = cursor(input.cursor, q, kind);
  const projects = (await source.projects())
    .filter((project) => actor.role === 'admin' || actor.projects.includes(project.id))
    .filter((project) => !start || project.id >= start.project)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const matches = (...values: string[]) => values.some((value) => value.toLowerCase().includes(q));
  const encode = (project: string, after: string) =>
    Buffer.from(JSON.stringify({ q, kind, project, after })).toString('base64url');
  // At most ten project lookups per request; each project page is capped at 50.
  // Recheck the scope even when a caller supplies or changes a cursor.
  for (const [index, project] of projects.slice(0, 10).entries()) {
    const after = start?.project === project.id ? start.after : '';
    const scoped = scopeForProject(actor, project.id);
    const base = '/projects/' + project.id;
    const item = (id: string, name: string, detail?: string): DirectorySearchResult => ({
      kind,
      projectId: project.id,
      projectName: project.name,
      id,
      name,
      ...(detail && { detail }),
    });
    let items: DirectorySearchResult[] = [];
    let next: string | null = null;
    if (kind === 'project') {
      if (matches(project.id, project.name)) items = [item(project.id, project.name)];
    } else if (kind === 'tenant') {
      const rows = project.tenants
        .filter(
          (tenant) =>
            tenant.id > after &&
            matches(tenant.id, tenant.name) &&
            operatorMayAccess(scoped, 'GET', base + '/tenants/' + tenant.id),
        )
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .slice(0, 51);
      items = rows.slice(0, 50).map((tenant) => item(tenant.id, tenant.name));
      next = rows.length > 50 ? rows[49]!.id : null;
    } else if (kind === 'team' && operatorMayAccess(scoped, 'GET', base + '/developer-teams')) {
      const page = nativeTeams?.enabled
        ? await nativeTeams.search(project.id, q, after)
        : await source.developerTeams.list(project.id, scoped, after, q);
      items = page.items.map((team) => item(team.id, team.name));
      next = page.next;
    } else if (
      kind === 'component' &&
      operatorMayAccess(scoped, 'GET', base + '/catalog-components') &&
      (await nativeAllowed('GET', base + '/catalog-components'))
    ) {
      const page = await source.catalogComponents.list(project.id, {
        search: q,
        status: 'active',
        ...(after && { cursor: after }),
      });
      items = page.items.map((component) => item(component.id, component.name, component.kind));
      next = page.next;
    } else if (
      kind === 'application' &&
      operatorMayAccess(scoped, 'GET', base + '/applications') &&
      (await nativeAllowed('GET', base + '/applications'))
    ) {
      const page = source.applications.search(project.id, scoped, q, after);
      items = page.items.map((application) =>
        item(application.id, application.name, application.state),
      );
      next = page.next;
    }
    if (next || items.length)
      return {
        items,
        next: next
          ? encode(project.id, next)
          : projects[index + 1]
            ? encode(projects[index + 1]!.id, '')
            : null,
      };
  }
  return { items: [], next: projects[10] ? encode(projects[10]!.id, '') : null };
}
