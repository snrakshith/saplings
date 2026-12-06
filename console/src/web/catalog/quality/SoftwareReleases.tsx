import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import plans from 'virtual:saplings-console-scaffolds';
import type {
  ConsoleSoftwareRelease,
  ConsoleSoftwareReleaseEvent,
  ConsoleSession,
} from '@saplings/types/console';
import { download, message, type consoleApi } from '../../api.js';

type Page = { items: ConsoleSoftwareRelease[]; next: string | null };

export function SoftwareReleases({
  api,
  operator,
  projectId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
}) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/software-releases';
  const [page, setPage] = useState<Page>({ items: [], next: null });
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [version, setVersion] = useState('0.1.0');
  const [profile, setProfile] = useState(
    plans.some((p) => p.id === 'category/internal-enterprise-tools')
      ? 'category/internal-enterprise-tools'
      : (plans[0]?.id ?? ''),
  );
  const [busy, setBusy] = useState(false);
  const [archiveCheck, setArchiveCheck] = useState<{
    id: string;
    revision: number;
    allowed: boolean;
    applications: { id: string; state: string }[];
    components: { id: string; name: string }[];
    truncated: boolean;
  }>();
  const [error, setError] = useState('');
  const [history, setHistory] = useState<{
    id: string;
    items: ConsoleSoftwareReleaseEvent[];
    next: number | null;
  }>();
  const [review, setReview] = useState<{ digest: string; plan: unknown }>();
  const canEdit = ['admin', 'editor'].includes(operator.role);
  const canPublish = ['admin', 'operator'].includes(operator.role);

  useEffect(() => {
    let active = true;
    void api<Page>(base).then(
      (result) => {
        if (active) setPage(result);
      },
      (cause) => {
        if (active) setError(message(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [api, base]);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Project software release catalog</h2>
      <p>
        Register reviewed generated releases for {projectId}. Publishing is not deployment. The
        owner must be a registered project team.
      </p>
      {error && <p role="alert">{error}</p>}
      {canEdit && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const category = profile.startsWith('category/');
              const plan = await api<unknown>('/developer-tools', 'POST', {
                tool: category ? 'create_category_application' : 'create_application',
                arguments: category ? { name, category: profile.slice(9) } : { name, profile },
              });
              const bytes = await crypto.subtle.digest(
                'SHA-256',
                new TextEncoder().encode(JSON.stringify(plan)),
              );
              const digest = Array.from(new Uint8Array(bytes), (byte) =>
                byte.toString(16).padStart(2, '0'),
              ).join('');
              setReview({ plan, digest });
            });
          }}
        >
          <fieldset disabled={busy}>
            <label className="field">
              Release application name
              <input
                required
                maxLength={64}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setReview(undefined);
                }}
              />
            </label>
            <label className="field">
              Owner team key
              <input
                required
                maxLength={64}
                value={owner}
                onChange={(event) => {
                  setOwner(event.target.value);
                  setReview(undefined);
                }}
              />
            </label>
            <label className="field">
              Release version
              <input
                required
                maxLength={64}
                value={version}
                onChange={(event) => {
                  setVersion(event.target.value);
                  setReview(undefined);
                }}
              />
            </label>
            <label className="field">
              Release scaffold profile
              <select
                required
                value={profile}
                onChange={(event) => {
                  setProfile(event.target.value);
                  setReview(undefined);
                }}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id}
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={!profile}>
              Review release generation
            </Button>
            {review && (
              <>
                <p style={{ overflowWrap: 'anywhere' }}>Plan SHA-256: {review.digest}</p>
                <Button
                  type="button"
                  onClick={() => download(name + '.generation-plan.json', review.plan)}
                >
                  Download reviewed release plan
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (!window.confirm('Register this exact generated plan as a draft release?'))
                      return;
                    void run(async () => {
                      await api(base, 'POST', {
                        name,
                        owner,
                        version,
                        profile,
                        expectedDigest: review.digest,
                      });
                      setReview(undefined);
                      setPage(await api<Page>(base));
                    });
                  }}
                >
                  Register draft release
                </Button>
              </>
            )}
          </fieldset>
        </form>
      )}
      {page.items.length === 0 && <p>No software releases registered.</p>}
      {page.items.map((release) => (
        <div className="panel" key={release.id}>
          <h3>
            {release.name} · {release.version}
          </h3>
          <p>
            {release.owner} · {release.status} · {release.fileCount} generated files
          </p>
          <p style={{ overflowWrap: 'anywhere' }}>SHA-256: {release.digest}</p>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const artifact = await api<{ filename: string; sha256: string; base64: string }>(
                  base + '/' + release.id + '/source',
                );
                const bytes = Uint8Array.from(atob(artifact.base64), (value) =>
                  value.charCodeAt(0),
                );
                const hash = await crypto.subtle.digest('SHA-256', bytes);
                const digest = Array.from(new Uint8Array(hash), (byte) =>
                  byte.toString(16).padStart(2, '0'),
                ).join('');
                if (digest !== artifact.sha256) throw Error('Source archive integrity mismatch.');
                const url = URL.createObjectURL(new Blob([bytes], { type: 'application/x-tar' }));
                const link = document.createElement('a');
                link.href = url;
                link.download = artifact.filename;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              })
            }
          >
            Download source archive
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const result = await api<{
                  items: ConsoleSoftwareReleaseEvent[];
                  next: number | null;
                }>(base + '/' + release.id + '/history');
                setHistory({ id: release.id, ...result });
              })
            }
          >
            Release history
          </Button>
          {history?.id === release.id && (
            <section aria-label="Release history">
              {history.items.length === 0 && <p>No recorded release events.</p>}
              {history.items.map((event) => (
                <p key={event.revision}>
                  Revision {event.revision}: {event.action} · {event.actor} · {event.at}
                </p>
              ))}
              {history.next !== null && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await api<{
                        items: ConsoleSoftwareReleaseEvent[];
                        next: number | null;
                      }>(base + '/' + release.id + '/history?after=' + history.next);
                      setHistory({ id: release.id, ...result });
                    })
                  }
                >
                  Next history page
                </Button>
              )}
            </section>
          )}
          {canPublish && release.status !== 'archived' && (
            <>
              {release.status === 'draft' && release.createdBy !== operator.id && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm('Publish reviewed catalog metadata?')) return;
                    void run(async () => {
                      await api(base + '/' + release.id, 'POST', {
                        action: 'publish',
                        revision: release.revision,
                      });
                      setPage(await api<Page>(base));
                    });
                  }}
                >
                  Publish release
                </Button>
              )}
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await api<Omit<NonNullable<typeof archiveCheck>, 'id'>>(
                      base + '/' + release.id + '/archive-preflight',
                    );
                    setArchiveCheck({ id: release.id, ...result });
                  })
                }
              >
                Archive dependency preflight
              </Button>
              {archiveCheck?.id === release.id && (
                <section aria-label="Archive dependencies">
                  <p>
                    {archiveCheck.allowed
                      ? 'No active release references.'
                      : 'Archive blocked by active release references.'}
                  </p>
                  {archiveCheck.applications.map((a) => (
                    <p key={a.id}>
                      Application: {a.id} · {a.state}
                    </p>
                  ))}
                  {archiveCheck.components.map((c) => (
                    <p key={c.id}>Consumer: {c.name}</p>
                  ))}
                  {archiveCheck.truncated && <p>Additional references exist.</p>}
                </section>
              )}
              <Button
                type="button"
                disabled={
                  busy ||
                  archiveCheck?.id !== release.id ||
                  archiveCheck.revision !== release.revision ||
                  !archiveCheck.allowed
                }
                onClick={() => {
                  if (!window.confirm('Archive this catalog release?')) return;
                  void run(async () => {
                    await api(base + '/' + release.id, 'POST', {
                      action: 'archive',
                      revision: release.revision,
                    });
                    setArchiveCheck(undefined);
                    setPage(await api<Page>(base));
                  });
                }}
              >
                Archive release
              </Button>
            </>
          )}
        </div>
      ))}
      {page.next && (
        <Button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              setPage(await api<Page>(base + '?after=' + encodeURIComponent(page.next!)));
            })
          }
        >
          Next release page
        </Button>
      )}
      <Button
        type="button"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            setPage(await api<Page>(base));
          })
        }
      >
        Refresh releases
      </Button>
    </section>
  );
}
