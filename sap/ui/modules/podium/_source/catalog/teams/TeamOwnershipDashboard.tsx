import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../../api.js';

type Component = { id: string; name: string; kind: string; status: string; version?: string };
type Page = { items: Component[]; next: string | null };

/** Uses the existing authorized project catalog. Ownership labels are not access grants. */
export function TeamOwnershipDashboard({
  api,
  projectId,
  teamId,
}: {
  api: ReturnType<typeof consoleApi>;
  projectId: string;
  teamId: string;
}) {
  const base =
    '/projects/' +
    encodeURIComponent(projectId) +
    '/catalog-components?team=' +
    encodeURIComponent(teamId);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setPage(undefined);
    setError('');
    void api<Page>(base, 'GET', undefined, undefined, undefined, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setPage(result);
      },
      (cause) => {
        if (!controller.signal.aborted) setError(message(cause));
      },
    );
    return () => controller.abort();
  }, [api, base]);
  async function load(cursor?: string) {
    setBusy(true);
    setError('');
    try {
      setPage(await api<Page>(base + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Team ownership dashboard">
      <h4>Owned catalog components</h4>
      <p>
        Project-scoped catalog ownership labels. These do not grant access and are not team-level
        quality or DORA measurements.
      </p>
      {error && <p role="alert">{error}</p>}
      {!page && !error && <p role="status">Loading catalog ownership…</p>}
      {page && (
        <>
          <p>
            This page: {page.items.length} components ·{' '}
            {page.items.filter((item) => item.status === 'active').length} active
          </p>
          {page.items.length === 0 && <p>No matching catalog components.</p>}
          <ul>
            {page.items.map((item) => (
              <li key={item.id}>
                {item.name} · {item.kind} · {item.status}
                {item.version ? ' · ' + item.version : ''}
              </li>
            ))}
          </ul>
          <Button type="button" disabled={busy} onClick={() => void load()}>
            Refresh ownership
          </Button>
          {page.next && (
            <Button type="button" disabled={busy} onClick={() => void load(page.next!)}>
              Next owned components
            </Button>
          )}
        </>
      )}
      {!page && error && (
        <Button type="button" disabled={busy} onClick={() => void load()}>
          Retry ownership
        </Button>
      )}
    </section>
  );
}
