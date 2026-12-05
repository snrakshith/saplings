import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import type {
  ConsoleSoftwareRelease,
  ConsoleSoftwareReleaseEvent,
  ConsoleSession,
} from '@saplings/types/console';
import { download, message, type consoleApi } from '../api.js';

import { verifiedReleaseBytes } from '../release-download.js';
import type { ReleaseGovernance } from '../../release-policy.js';
type Release = ConsoleSoftwareRelease & {governance:Omit<ReleaseGovernance,'provenance'> & {provenance:{state:'unsigned'|'signed';keyId?:string}};channel:string;supersedesVersion:string|null;replacementVersion:string|null};
type Page = { items: Release[]; next: string | null };
type GovernanceAction = 'repository-propose'|'repository-approve'|'sign'|'reject'|'reopen'|'publish'|'deprecate';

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
  const [profile, setProfile] = useState('category/internal-enterprise-tools');
  const [preflight,setPreflight]=useState<{id:string;checks:{key:string;ok:boolean}[];ready:boolean;statement:string|null}>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<{
    id: string;
    items: (ConsoleSoftwareReleaseEvent & {detail?:string|null})[];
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

  async function operate(release:Release,action:GovernanceAction,input:Record<string,unknown>={}){
    await api(base+'/'+release.id,'POST',{action,revision:release.revision,...input});
    setPreflight(undefined);
    setPage(await api<Page>(base));
  }
  return (
    <section className="panel">
      <h2>Project software release catalog</h2>
      <p>Register reviewed generated releases for {projectId}. Publishing is not deployment.</p>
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
              <input
                required
                maxLength={73}
                value={profile}
                onChange={(event) => {
                  setProfile(event.target.value);
                  setReview(undefined);
                }}
              />
            </label>
            <Button type="submit">Review release generation</Button>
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
            {release.owner} · {release.status} · {release.channel} · {release.fileCount} generated files
          </p>
          <p style={{ overflowWrap: 'anywhere' }}>SHA-256: {release.digest}</p>
          <p>Artifact: {release.governance.artifactId ?? 'Unbound legacy source'} · Provenance: {release.governance.provenance.state}</p>
          {release.governance.repository && <p>Repository: {release.governance.repository.name} · Commit: {release.governance.repository.commit} · {release.governance.repository.approvedBy ? 'Owner reviewed' : 'Review pending'}</p>}
          {release.governance.rejection && <p role="status">Rejected: {release.governance.rejection}</p>}
          {release.governance.supersedes && <p>Supersedes: {release.supersedesVersion ?? release.governance.supersedes}</p>}
          {release.governance.deprecatedBy && <p role="status">Deprecated. Replacement: {release.replacementVersion ?? release.governance.deprecatedBy}</p>}
          {release.status==='draft' && <>
            {canEdit && !release.governance.repository?.approvedBy && <Button type="button" disabled={busy} onClick={()=>{
              const commit=window.prompt('Exact source commit SHA (40 lowercase hexadecimal characters)');
              if(commit)void run(()=>operate(release,'repository-propose',{commit}));
            }}>Resolve configured repository</Button>}
            {release.governance.repository && !release.governance.repository.approvedBy && <Button type="button" disabled={busy} onClick={()=>{
              if(window.confirm('Approve the exact displayed repository and commit as independent team owner?'))void run(()=>operate(release,'repository-approve'));
            }}>Review repository association</Button>}
            {canPublish && release.governance.provenance.state==='unsigned' && <Button type="button" disabled={busy} onClick={()=>{
              const keyId=window.prompt('Trusted signing key ID'),signature=keyId&&window.prompt('Base64 Ed25519 signature of the release provenance statement');
              if(keyId&&signature)void run(()=>operate(release,'sign',{keyId,signature}));
            }}>Attach verified provenance signature</Button>}
            {canPublish && !release.governance.rejection && <Button type="button" disabled={busy} onClick={()=>{
              const reason=window.prompt('Rejection reason');if(reason)void run(()=>operate(release,'reject',{reason}));
            }}>Reject draft</Button>}
            {canEdit && release.governance.rejection && <Button type="button" disabled={busy} onClick={()=>void run(()=>operate(release,'reopen'))}>Reopen draft</Button>}
            <Button type="button" disabled={busy} onClick={()=>void run(async()=>{
              const result=await api<{checks:{key:string;ok:boolean}[];ready:boolean;statement:string|null}>(base+'/'+release.id+'/preflight');
              setPreflight({id:release.id,...result});
            })}>Publish preflight</Button>
            {preflight?.id===release.id && <section aria-label="Publication checks">{preflight.checks.map(c=><p key={c.key}>{c.key}: {c.ok?'Passed':'Blocked'}</p>)}{preflight.statement && <><p>Canonical provenance statement for external signing:</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preflight.statement}</pre></>}</section>}
          </>}
          {canPublish && release.status==='published' && !release.governance.deprecatedBy && <Button type="button" disabled={busy} onClick={()=>{
            const replacement=window.prompt('Published replacement release ID');if(replacement)void run(()=>operate(release,'deprecate',{replacement}));
          }}>Deprecate release</Button>}
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const artifact = await api<{ filename: string; sha256: string; base64: string }>(
                  base + '/' + release.id + '/source',
                );
                const bytes = await verifiedReleaseBytes(artifact,release.governance.artifactId,async (data)=>{
                  const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(data));
                  return Array.from(new Uint8Array(hash),value=>value.toString(16).padStart(2,'0')).join('');
                });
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
                  Revision {event.revision}: {event.action} · {event.actor} · {event.at}{event.detail ? ' · '+event.detail : ''}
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
              {release.status === 'draft' && release.createdBy !== operator.id && preflight?.id === release.id && preflight.ready && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm('Publish reviewed catalog metadata?')) return;
                    const supersedes=window.prompt('Previous published release ID (optional)','');
                    if(supersedes===null)return;
                    void run(()=>operate(release,'publish',supersedes?{supersedes}:{}));
                  }}
                >
                  Publish release
                </Button>
              )}
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm('Archive this catalog release?')) return;
                  void run(async () => {
                    await api(base + '/' + release.id, 'POST', {
                      action: 'archive',
                      revision: release.revision,
                    });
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
