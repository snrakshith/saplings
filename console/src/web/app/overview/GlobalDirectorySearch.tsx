import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type {
  DirectorySearchKind,
  DirectorySearchPage,
  DirectorySearchResult,
} from '../../../directory-search.js';
import { message, type consoleApi } from '../../api.js';

export function GlobalDirectorySearch({
  api,
  openResult,
}: {
  api: ReturnType<typeof consoleApi>;
  openResult: (result: DirectorySearchResult) => void;
}) {
  const [kind, setKind] = useState<DirectorySearchKind>('component');
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState<{ q: string; kind: DirectorySearchKind }>();
  const [page, setPage] = useState<DirectorySearchPage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function search(cursor?: string) {
    const term = cursor ? applied : { q: query.trim(), kind };
    if (!term?.q) return;
    setBusy(true);
    setError('');
    setPage(undefined);
    try {
      const params = new URLSearchParams({ ...term, ...(cursor && { cursor }) });
      setPage(await api<DirectorySearchPage>('/directory-search?' + params.toString()));
      setApplied(term);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel" aria-label="Global directory search">
      <h2>Search accessible resources</h2>
      <p>
        Search across authorized projects, tenants, project teams, applications and active catalog
        components. Results are paginated by project.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Search category
            <select
              value={kind}
              onChange={(event) => {
                const next = event.target.value;
                if (
                  next === 'project' ||
                  next === 'tenant' ||
                  next === 'team' ||
                  next === 'component' ||
                  next === 'application'
                ) {
                  setKind(next);
                  setPage(undefined);
                  setApplied(undefined);
                }
              }}
            >
              <option value="component">Catalog components</option>
              <option value="team">Project teams</option>
              <option value="application">Applications</option>
              <option value="project">Projects</option>
              <option value="tenant">Tenants</option>
            </select>
          </label>
          <label className="field">
            Name or ID (applications also match tags)
            <input
              required
              maxLength={100}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(undefined);
                setApplied(undefined);
              }}
            />
          </label>
          <Button type="submit" disabled={!query.trim()}>
            Search directory
          </Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {page && (
        <>
          {page.items.length === 0 && <p>No matches in this page.</p>}
          <ul>
            {page.items.map((result) => (
              <li key={result.projectId + ':' + result.kind + ':' + result.id}>
                <strong>{result.name}</strong> · {result.projectName} · {result.id}
                {result.detail && ' · ' + result.detail}
                <Button type="button" onClick={() => openResult(result)}>
                  {result.kind === 'team'
                    ? 'Open project teams'
                    : result.kind === 'component'
                      ? 'Open project catalog'
                      : result.kind === 'application'
                        ? 'Open application project'
                        : 'Open workspace'}
                </Button>
              </li>
            ))}
          </ul>
          {page.next && (
            <Button type="button" disabled={busy} onClick={() => void search(page.next!)}>
              Next search page
            </Button>
          )}
        </>
      )}
    </section>
  );
}
