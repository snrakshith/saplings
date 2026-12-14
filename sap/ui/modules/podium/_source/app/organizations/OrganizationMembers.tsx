import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message, type consoleApi } from '../../api.js';

type Member = {
  id: string;
  role: string;
  owner: boolean;
  username: string | null;
  email: string | null;
  emailVerified: boolean;
  enabled: boolean;
  suspended: boolean;
};
type MemberPage = {
  items: Member[];
  revision: number;
  next: string | null;
  invitationDomains: string[] | null;
};
type InvitationPage = {
  items: {
    id: string;
    email: string;
    expiresAt: number;
    deliveryStatus?: 'manual' | 'queued' | 'sending' | 'sent' | 'failed';
  }[];
  next: string | null;
};
export function OrganizationMembers({
  api,
  organizationId,
  owner,
  canArchive,
  onOrganizationChanged,
}: {
  api: ReturnType<typeof consoleApi>;
  organizationId: string;
  owner: boolean;
  canArchive: boolean;
  onOrganizationChanged: () => void;
}) {
  const path = '/platform-organizations/' + encodeURIComponent(organizationId) + '/admin';
  const [members, setMembers] = useState<MemberPage>();
  const [invites, setInvites] = useState<InvitationPage>();
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState<string>();
  const [audit, setAudit] = useState<{
    items: {
      id: string;
      actor: string;
      action: string;
      target: string;
      at: number;
      requestId?: string;
    }[];
    next: string | null;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setToken(undefined);
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  const loadMembers = async (after?: string, term = appliedQuery) => {
    setMembers(
      await api<MemberPage>(path, 'POST', {
        action: 'members',
        ...(after && { after }),
        ...(term && { search: term }),
      }),
    );
    setAppliedQuery(term);
  };
  const loadInvites = async (after?: string) =>
    setInvites(
      await api<InvitationPage>(path, 'POST', { action: 'invitations', ...(after && { after }) }),
    );
  return (
    <section className="panel" aria-label="Organization member administration">
      <h4>Organization users and invitations</h4>
      <p>
        Role changes and removal require fresh MFA. The organization owner is protected.
        Organization roles do not replace Console project grants.
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        <Button
          type="button"
          onClick={() =>
            void run(async () => {
              await loadMembers();
              await loadInvites();
            })
          }
        >
          Load users and invitations
        </Button>
        {members && (
          <>
            {owner && (
              <Button
                type="button"
                onClick={() => {
                  const name = window.prompt('New organization display name')?.trim();
                  if (name)
                    void run(async () => {
                      await api(path, 'POST', {
                        action: 'organization-rename',
                        name,
                        revision: members.revision,
                      });
                      onOrganizationChanged();
                    });
                }}
              >
                Rename organization
              </Button>
            )}
            {canArchive && owner && (
              <Button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Archive this detached organization permanently? Export its audit and remove active members, invitations and teams first.',
                    )
                  )
                    void run(async () => {
                      await api(path, 'POST', {
                        action: 'organization-archive',
                        revision: members.revision,
                      });
                      onOrganizationChanged();
                    });
                }}
              >
                Archive organization
              </Button>
            )}
            <label className="field">
              Search organization members
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
              />
            </label>
            <Button
              type="button"
              onClick={() => void run(() => loadMembers(undefined, query.trim()))}
            >
              Search members
            </Button>
            {members.invitationDomains !== null && (
              <p>
                Approved invitation domains:{' '}
                {members.invitationDomains.length
                  ? members.invitationDomains.join(', ')
                  : 'None configured — invitations unavailable'}
              </p>
            )}
            {members.items.length === 0 && <p>No matching members.</p>}
            <ul>
              {members.items.map((member) => (
                <li key={member.id}>
                  {member.username ?? member.id} · {member.email ?? 'No email'} · {member.role} ·{' '}
                  {member.suspended
                    ? 'Suspended in organization'
                    : member.enabled
                      ? 'Enabled'
                      : 'Disabled'}
                  {member.emailVerified ? ' · Verified' : ' · Unverified'}
                  {!member.owner &&
                    !member.suspended &&
                    member.enabled &&
                    owner &&
                    ['org-member', 'org-admin'].includes(member.role) && (
                      <Button
                        type="button"
                        onClick={() => {
                          const role = member.role === 'org-member' ? 'org-admin' : 'org-member';
                          if (
                            window.confirm(
                              'Change organization role and revoke the member’s sessions?',
                            )
                          )
                            void run(async () => {
                              await api(path, 'POST', {
                                action: 'member-role',
                                userId: member.id,
                                role,
                                revision: members.revision,
                              });
                              await loadMembers();
                            });
                        }}
                      >
                        {member.role === 'org-member' ? 'Make organization admin' : 'Make member'}
                      </Button>
                    )}
                  {!member.owner &&
                    (member.role === 'org-member' || (owner && member.role === 'org-admin')) && (
                      <Button
                        type="button"
                        disabled={member.suspended && !member.enabled}
                        onClick={() => {
                          const action = member.suspended ? 'member-reactivate' : 'member-suspend';
                          if (
                            window.confirm(
                              member.suspended
                                ? 'Reactivate organization membership? Team assignments must be restored separately.'
                                : 'Suspend organization access, remove team assignments and revoke native sessions?',
                            )
                          )
                            void run(async () => {
                              await api(path, 'POST', {
                                action,
                                userId: member.id,
                                revision: members.revision,
                              });
                              await loadMembers();
                            });
                        }}
                      >
                        {member.suspended ? 'Reactivate member' : 'Suspend member'}
                      </Button>
                    )}
                  {!member.owner &&
                    (member.role === 'org-member' || (owner && member.role === 'org-admin')) && (
                      <Button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              'Remove this membership and revoke the member’s sessions?',
                            )
                          )
                            void run(async () => {
                              await api(path, 'POST', {
                                action: 'member-remove',
                                userId: member.id,
                                revision: members.revision,
                              });
                              await loadMembers();
                            });
                        }}
                      >
                        Remove member
                      </Button>
                    )}
                </li>
              ))}
            </ul>
            {members.next && (
              <Button type="button" onClick={() => void run(() => loadMembers(members.next!))}>
                Next members
              </Button>
            )}
          </>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const result = await api<{ token: string }>(path, 'POST', {
                action: 'invite',
                email,
              });
              setToken(result.token);
              setEmail('');
              await loadInvites();
            });
          }}
        >
          <label className="field">
            Invite or reissue for email
            <input
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <Button type="submit">Issue invitation</Button>
        </form>
        {token && (
          <p role="status">
            Share securely with the intended recipient. Organization ID:{' '}
            <code>{organizationId}</code>. Token shown once: <code>{token}</code>
          </p>
        )}
        {invites && (
          <ul>
            {invites.items.map((invite) => (
              <li key={invite.id}>
                {invite.email} · Expires {new Date(invite.expiresAt).toLocaleString()} · Delivery:{' '}
                {invite.deliveryStatus ?? 'manual'}
                <Button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      await api(path, 'POST', { action: 'invite-revoke', invitationId: invite.id });
                      await loadInvites();
                    })
                  }
                >
                  Revoke invitation
                </Button>
              </li>
            ))}
          </ul>
        )}
        {invites?.next && (
          <Button type="button" onClick={() => void run(() => loadInvites(invites.next!))}>
            Next invitations
          </Button>
        )}
        <Button
          type="button"
          onClick={() =>
            void run(async () => setAudit(await api(path, 'POST', { action: 'audit' })))
          }
        >
          Load organization audit
        </Button>
        {audit && (
          <>
            <p>{audit.items.length} organization mutation events on this page.</p>
            <ul>
              {audit.items.map((event) => (
                <li key={event.id}>
                  {new Date(event.at).toLocaleString()} · {event.actor} · {event.action} ·{' '}
                  {event.target}
                  {event.requestId && <> · request {event.requestId}</>}
                </li>
              ))}
            </ul>
            {audit.next && (
              <Button
                type="button"
                onClick={() =>
                  void run(async () => {
                    setAudit(await api(path, 'POST', { action: 'audit', before: audit.next }));
                  })
                }
              >
                Next audit page
              </Button>
            )}
            <Button type="button" onClick={() => download('organization-audit.json', audit)}>
              Export audit page
            </Button>
          </>
        )}
      </fieldset>
    </section>
  );
}
