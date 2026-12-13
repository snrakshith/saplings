import { FeatureOverview } from '../../components/FeatureOverview.js';
import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message, type consoleApi } from '../../api.js';
import type { ConsoleSession } from '../../../contracts.js';
import { NameEditor } from '../../app/overview/NameEditor.js';
import { TeamRoleEditor, type TeamRole } from './TeamRoleEditor.js';
import { TeamOwnershipDashboard } from './TeamOwnershipDashboard.js';
type Team = { id: string; name: string; owner: string; revision: number };
type Detail = {
  team: Team;
  members: { principal: string; roleId: string | null }[];
  roles: TeamRole[];
  permissions: { effective: string[]; owner: boolean };
};
type Review = {
  invites: { id: string; recipient: string; expires: number }[];
  transfers: { id: string; target: string; revision: number }[];
  next: number | null;
};
export function TeamAdministration({
  api,
  operator,
  projectId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId: string;
}) {
  const base = '/projects/' + encodeURIComponent(projectId) + '/developer-teams';
  const [page, setPage] = useState<{ items: Team[]; next: string | null }>({
    items: [],
    next: null,
  });
  const [detail, setDetail] = useState<Detail>(),
    [review, setReview] = useState<Review>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [newRoleId, setNewRoleId] = useState(''),
    [newRoleName, setNewRoleName] = useState(''),
    [roleInvite, setRoleInvite] = useState(false);
  const [id, setId] = useState(''),
    [name, setName] = useState(''),
    [recipient, setRecipient] = useState(''),
    [target, setTarget] = useState(''),
    [role, setRole] = useState('');
  const [invite, setInvite] = useState<{ id: string; token: string; recipient: string }>(),
    [decisionTeam, setDecisionTeam] = useState(''),
    [decisionId, setDecisionId] = useState(''),
    [secret, setSecret] = useState(''),
    [transferId, setTransferId] = useState(''),
    [transferRevision, setTransferRevision] = useState('1');
  const path = (id: string) => base + '/' + encodeURIComponent(id);
  const load = async () => setPage(await api<typeof page>(base));
  useEffect(() => {
    let active = true;
    void api<typeof page>(base).then(
      (r) => {
        if (active) setPage(r);
      },
      (e) => {
        if (active) setError(message(e));
      },
    );
    return () => {
      active = false;
    };
  }, [api, base]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function select(teamId: string) {
    setInvite(undefined);
    setReview(undefined);
    const d = await api<Detail>(path(teamId));
    setDetail(d);
    if (d.permissions.effective.includes('members'))
      setReview(await api<Review>(path(teamId) + '/access-review'));
  }
  async function operate(action: string, input: unknown) {
    if (!detail) return;
    await api(path(detail.team.id) + '/' + action, 'POST', input);
    await select(detail.team.id);
    await load();
  }
  const allowed = (p: string) => detail?.permissions.effective.includes(p);
  return (
    <section className="panel" aria-label="Developer team administration">
      <FeatureOverview
        title="Developer team administration"
        scope="Selected project"
        description="Create teams, manage memberships and review invitations. Team roles do not grant project access."
        metrics={[
          { label: 'Teams on this page', value: page.items.length },
          { label: 'Selected team', value: detail?.team.name ?? 'None' },
          { label: 'Selected team members', value: detail?.members.length ?? '—' },
        ]}
      />
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {['admin', 'editor'].includes(operator.role) && (
          <form
            className="feature-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api(base, 'POST', { id, name });
                await load();
                await select(id);
                setId('');
                setName('');
              });
            }}
          >
            <h3>Create a team</h3>
            <div className="fields">
              <label className="field">
                Team key
                <input required value={id} onChange={(e) => setId(e.target.value)} />
              </label>
              <label className="field">
                Team name
                <input required value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            </div>
            <Button type="submit">Create developer team</Button>
          </form>
        )}
        <h3>Team directory</h3>
        {!page.items.length && (
          <p className="muted">
            No teams on this page. Create a team or accept an invitation below.
          </p>
        )}
        <ul className="rows feature-inventory">
          {page.items.map((t) => (
            <li key={t.id}>
              <div>
                <strong>{t.name}</strong>
                <p>
                  {t.id} · owner {t.owner}
                </p>
              </div>
              <Button variant="outlined" type="button" onClick={() => void run(() => select(t.id))}>
                Open team {t.name}
              </Button>
            </li>
          ))}
        </ul>
        {page.next && (
          <Button
            type="button"
            onClick={() =>
              void run(async () =>
                setPage(await api<typeof page>(base + '?after=' + encodeURIComponent(page.next!))),
              )
            }
          >
            Next teams
          </Button>
        )}
        {detail && (
          <section className="feature-form team-detail" aria-label="Selected team">
            <h3>{detail.team.name}</h3>
            <p>
              Owner: {detail.team.owner} · revision {detail.team.revision}
            </p>
            <p>Effective permissions: {detail.permissions.effective.join(', ')}</p>
            <TeamOwnershipDashboard
              key={projectId + ':' + detail.team.id}
              api={api}
              projectId={projectId}
              teamId={detail.team.id}
            />
            {allowed('members') && (
              <NameEditor
                key={detail.team.id + ':' + detail.team.revision}
                label="Team display name"
                initial={detail.team.name}
                save={async (name) => {
                  if (busy) throw Error('Another team operation is running.');
                  await operate('rename', { name, revision: detail.team.revision });
                }}
              />
            )}
            <ul>
              {detail.members.map((m) => (
                <li key={m.principal}>
                  {m.principal} · {m.roleId ?? 'member'}
                </li>
              ))}
            </ul>
            {allowed('invite') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const result = await api<{ id: string; token: string; recipient: string }>(
                      path(detail.team.id) + '/invite',
                      'POST',
                      { recipient, ttlHours: 24 },
                    );
                    await select(detail.team.id);
                    setInvite(result);
                    setRecipient('');
                  });
                }}
              >
                <label>
                  Invite principal
                  <input
                    required
                    value={recipient}
                    onChange={(e) => setRecipient(e.target.value)}
                  />
                </label>
                <Button type="submit">Issue team invitation</Button>
              </form>
            )}
            {invite && (
              <section aria-label="One-time invitation">
                <p>Share only with {invite.recipient}. The token is shown once.</p>
                <p>Invitation ID: {invite.id}</p>
                <p>Invitation token: {invite.token}</p>
                <Button type="button" onClick={() => setInvite(undefined)}>
                  Hide invitation token
                </Button>
              </section>
            )}
            {allowed('members') && review && (
              <>
                <h4>Pending invitations</h4>
                {review.invites.map((i) => (
                  <p key={i.id}>
                    {i.recipient}{' '}
                    <Button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Revoke this invitation?'))
                          void run(() => operate('invite-revoke', { invitationId: i.id }));
                      }}
                    >
                      Revoke invitation {i.recipient}
                    </Button>
                  </p>
                ))}
                <Button
                  type="button"
                  onClick={() =>
                    void run(async () =>
                      download(
                        detail.team.id + '-access-review.json',
                        await api(path(detail.team.id) + '/access-review'),
                      ),
                    )
                  }
                >
                  Export access review
                </Button>
              </>
            )}
            {allowed('roles') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    await operate('role-create', {
                      roleId: newRoleId,
                      name: newRoleName,
                      rules: { allow: roleInvite ? ['read', 'invite'] : ['read'], deny: [] },
                    });
                    setNewRoleId('');
                    setNewRoleName('');
                    setRoleInvite(false);
                  });
                }}
              >
                <label>
                  New role key
                  <input
                    required
                    value={newRoleId}
                    onChange={(e) => setNewRoleId(e.target.value)}
                  />
                </label>
                <label>
                  New role name
                  <input
                    required
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={roleInvite}
                    onChange={(e) => setRoleInvite(e.target.checked)}
                  />
                  Allow invitations
                </label>
                <Button type="submit">Create team role</Button>
              </form>
            )}
            {allowed('roles') && (
              <section aria-label="Manage team roles">
                <h4>Manage team roles</h4>
                {detail.roles.length === 0 && <p>No custom roles yet.</p>}
                {detail.roles.map((item) => (
                  <TeamRoleEditor
                    key={
                      detail.team.id +
                      ':' +
                      detail.team.revision +
                      ':' +
                      item.id +
                      ':' +
                      item.revision
                    }
                    role={item}
                    busy={busy}
                    run={run}
                    preview={(input) => api(path(detail.team.id) + '/role-preview', 'POST', input)}
                    update={(input) => operate('role-update', input)}
                    archive={(input) => operate('role-archive', input)}
                  />
                ))}
              </section>
            )}
            {(allowed('roles') || allowed('members') || allowed('transfer')) && (
              <>
                <label>
                  Target team member
                  <select value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="">Select member</option>
                    {detail.members
                      .filter((m) => m.principal !== detail.team.owner)
                      .map((m) => (
                        <option key={m.principal}>{m.principal}</option>
                      ))}
                  </select>
                </label>
                {allowed('roles') && (
                  <>
                    <label>
                      Assigned role
                      <select value={role} onChange={(e) => setRole(e.target.value)}>
                        <option value="">Default member</option>
                        {detail.roles
                          .filter((r) => r.status === 'active')
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Button
                      type="button"
                      disabled={!target}
                      onClick={() =>
                        void run(() =>
                          operate('role-assign', {
                            principal: target,
                            roleId: role || null,
                            revision: detail.team.revision,
                          }),
                        )
                      }
                    >
                      Assign team role
                    </Button>
                  </>
                )}
                {allowed('members') && (
                  <Button
                    type="button"
                    disabled={!target}
                    onClick={() => {
                      if (window.confirm('Remove selected team member?'))
                        void run(() =>
                          operate('member-remove', {
                            principal: target,
                            revision: detail.team.revision,
                          }),
                        );
                    }}
                  >
                    Remove team member
                  </Button>
                )}
                {detail.permissions.owner && allowed('transfer') && (
                  <Button
                    type="button"
                    disabled={!target}
                    onClick={() =>
                      void run(async () => {
                        const result = await api<{ id: string; revision: number }>(
                          path(detail.team.id) + '/transfer-request',
                          'POST',
                          { principal: target, revision: detail.team.revision },
                        );
                        setTransferId(result.id);
                        setTransferRevision(String(result.revision));
                        await select(detail.team.id);
                      })
                    }
                  >
                    Request team ownership transfer
                  </Button>
                )}
              </>
            )}
            {review?.transfers.map((t) => (
              <p key={t.id}>
                Pending transfer: {t.target} · ID {t.id} · revision {t.revision}
              </p>
            ))}
          </section>
        )}
        <form
          className="feature-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await api(path(decisionTeam) + '/invite-decision', 'POST', {
                invitationId: decisionId,
                token: secret,
                decision: 'accept',
              });
              setSecret('');
              await load();
              await select(decisionTeam);
            });
          }}
        >
          <h3>Accept team invitation</h3>
          <label className="field">
            Invitation team key
            <input
              required
              value={decisionTeam}
              onChange={(e) => setDecisionTeam(e.target.value)}
            />
          </label>
          <label className="field">
            Invitation ID
            <input required value={decisionId} onChange={(e) => setDecisionId(e.target.value)} />
          </label>
          <label className="field">
            Invitation token
            <input
              required
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          <Button type="submit">Accept invitation</Button>
        </form>
        {detail && ['admin', 'editor'].includes(operator.role) && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                operate('transfer-approve', { transferId, revision: Number(transferRevision) }),
              );
            }}
          >
            <label>
              Transfer request ID
              <input required value={transferId} onChange={(e) => setTransferId(e.target.value)} />
            </label>
            <label>
              Transfer revision
              <input
                type="number"
                min="1"
                required
                value={transferRevision}
                onChange={(e) => setTransferRevision(e.target.value)}
              />
            </label>
            <Button type="submit">Approve ownership transfer</Button>
          </form>
        )}
      </fieldset>
    </section>
  );
}
