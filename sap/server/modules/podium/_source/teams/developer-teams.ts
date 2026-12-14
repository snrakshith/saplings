import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { InputError } from '../input.js';

type Actor = {
  id: string;
  role: string;
  projects: readonly string[];
  environments?: readonly string[];
};
type Team = { id: string; name: string; owner: string; revision: number };
type Member = { principal: string; roleId: string | null };
type Permission = 'read' | 'invite' | 'members' | 'roles' | 'transfer';
type Rules = { allow: Permission[]; deny: Permission[] };
type Role = Rules & { id: string; name: string; revision: number; status: string };
const permissions: Permission[] = ['read', 'invite', 'members', 'roles', 'transfer'];
const delegated: Permission[] = ['read', 'invite'];
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const key = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value))
    throw new InputError('Invalid team or role key.');
  return value;
};
const principal = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@-]{1,128}$/.test(value))
    throw new InputError('Invalid principal.');
  return value;
};
const revision = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new InputError('Invalid revision.');
  return value;
};
const label = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 100 ||
    /[\x00-\x1f\x7f]/.test(value)
  )
    throw new InputError('Invalid name.');
  return value.trim();
};
function rules(value: unknown): Rules {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new InputError('Invalid role rules.');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 2) throw new InputError('Invalid role rules.');
  const parse = (v: unknown): Permission[] => {
    if (
      !Array.isArray(v) ||
      v.length > delegated.length ||
      v.some((p) => !delegated.includes(p)) ||
      new Set(v).size !== v.length
    )
      throw new InputError('Unsupported delegated permissions.');
    return [...v].sort();
  };
  return { allow: parse(data.allow), deny: parse(data.deny) };
}
const schema = `
CREATE TABLE IF NOT EXISTS developer_teams(project_id TEXT NOT NULL REFERENCES projects(id),id TEXT NOT NULL,name TEXT NOT NULL,owner TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS developer_team_roles(project_id TEXT NOT NULL,team_id TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,rules TEXT NOT NULL CHECK(json_valid(rules)),revision INTEGER NOT NULL DEFAULT 1,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived')),PRIMARY KEY(project_id,team_id,id),FOREIGN KEY(project_id,team_id) REFERENCES developer_teams(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS developer_team_members(project_id TEXT NOT NULL,team_id TEXT NOT NULL,principal TEXT NOT NULL,role_id TEXT,PRIMARY KEY(project_id,team_id,principal),FOREIGN KEY(project_id,team_id) REFERENCES developer_teams(project_id,id),FOREIGN KEY(project_id,team_id,role_id) REFERENCES developer_team_roles(project_id,team_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS developer_team_invites(project_id TEXT NOT NULL,team_id TEXT NOT NULL,id TEXT NOT NULL,recipient TEXT NOT NULL,digest TEXT NOT NULL,expires INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','accepted','rejected','revoked')),PRIMARY KEY(project_id,team_id,id),FOREIGN KEY(project_id,team_id) REFERENCES developer_teams(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS developer_team_transfers(project_id TEXT NOT NULL,team_id TEXT NOT NULL,id TEXT NOT NULL,requester TEXT NOT NULL,target TEXT NOT NULL,revision INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','approved','cancelled')),PRIMARY KEY(project_id,team_id,id),FOREIGN KEY(project_id,team_id) REFERENCES developer_teams(project_id,id)) STRICT;
CREATE TABLE IF NOT EXISTS developer_team_events(sequence INTEGER PRIMARY KEY,project_id TEXT NOT NULL,team_id TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL) STRICT;
CREATE TRIGGER IF NOT EXISTS developer_team_events_no_update BEFORE UPDATE ON developer_team_events BEGIN SELECT RAISE(ABORT,'Team events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS developer_team_events_no_delete BEFORE DELETE ON developer_team_events BEGIN SELECT RAISE(ABORT,'Team events are append-only'); END;
`;

/** Team permissions narrow existing Console grants; they never grant project or environment access. */
export class DeveloperTeams {
  constructor(
    private readonly db: DatabaseSync,
    private readonly now = Date.now,
  ) {
    db.exec(schema);
  }
  private scope(project: string, actor: Actor) {
    principal(actor.id);
    if (
      !['admin', 'editor', 'operator', 'viewer'].includes(actor.role) ||
      (actor.role !== 'admin' &&
        (!actor.projects.includes(project) ||
          (actor.environments && !actor.environments.includes('shared'))))
    )
      throw new InputError('Project team access denied.', 403);
  }
  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private team(project: string, id: string): Team {
    const row = this.db
      .prepare('SELECT id,name,owner,revision FROM developer_teams WHERE project_id=? AND id=?')
      .get(project, key(id));
    if (!row) throw new InputError('Team not found.', 404);
    return row as unknown as Team;
  }
  private member(project: string, id: string, subject: string): Member | undefined {
    return this.db
      .prepare(
        'SELECT principal,role_id AS roleId FROM developer_team_members WHERE project_id=? AND team_id=? AND principal=?',
      )
      .get(project, id, subject) as unknown as Member | undefined;
  }
  private role(project: string, id: string, roleId: string): Role {
    const row = this.db
      .prepare(
        'SELECT id,name,rules,revision,status FROM developer_team_roles WHERE project_id=? AND team_id=? AND id=?',
      )
      .get(project, id, key(roleId));
    if (!row) throw new InputError('Role not found.', 404);
    const { rules: json, ...rest } = row;
    return { ...rest, ...rules(JSON.parse(String(json))) } as Role;
  }
  private event(project: string, id: string, actor: Actor, action: string) {
    this.db
      .prepare(
        'INSERT INTO developer_team_events(project_id,team_id,actor,action,at) VALUES(?,?,?,?,?)',
      )
      .run(project, id, actor.id, action, this.now());
  }
  private bump(project: string, id: string) {
    this.db
      .prepare('UPDATE developer_teams SET revision=revision+1 WHERE project_id=? AND id=?')
      .run(project, id);
  }
  explain(project: string, id: string, actor: Actor) {
    this.scope(project, actor);
    const team = this.team(project, id),
      member = this.member(project, id, actor.id);
    const direct =
      actor.role === 'admin'
        ? permissions
        : actor.role === 'editor'
          ? permissions
          : (['read'] as Permission[]);
    const owner = team.owner === actor.id && !!member;
    const custom = member?.roleId ? this.role(project, id, member.roleId) : null;
    const inherited = owner ? permissions : member ? (['read'] as Permission[]) : [];
    const allow = custom?.status === 'active' ? custom.allow : [];
    const deny = custom?.status === 'active' ? custom.deny : [];
    const effective =
      actor.role === 'admin'
        ? [...permissions]
        : permissions.filter(
            (p) =>
              direct.includes(p) &&
              (inherited.includes(p) || allow.includes(p)) &&
              !deny.includes(p),
          );
    return {
      direct: [...direct],
      inherited: [...inherited],
      allow,
      deny,
      effective,
      roleId: member?.roleId ?? null,
      owner,
    };
  }
  private require(project: string, id: string, actor: Actor, permission: Permission) {
    if (!this.explain(project, id, actor).effective.includes(permission))
      throw new InputError('Team permission denied.', 403);
    return this.team(project, id);
  }
  create(project: string, actor: Actor, input: { id: unknown; name: unknown }) {
    return this.tx(() => this.createWithinTransaction(project, actor, input));
  }
  /** Called by the atomic provisioning transaction; never expose as a standalone route. */
  createWithinTransaction(project: string, actor: Actor, input: { id: unknown; name: unknown }) {
    this.scope(project, actor);
    if (!['admin', 'editor'].includes(actor.role))
      throw new InputError('Team editor required.', 403);
    const id = key(input.id),
      name = label(input.name);
    {
      const result = this.db
        .prepare(
          'INSERT INTO developer_teams(project_id,id,name,owner) VALUES(?,?,?,?) ON CONFLICT DO NOTHING',
        )
        .run(project, id, name, actor.id);
      if (!result.changes) throw new InputError('Team already exists.', 409);
      this.db
        .prepare('INSERT INTO developer_team_members(project_id,team_id,principal) VALUES(?,?,?)')
        .run(project, id, actor.id);
      this.event(project, id, actor, 'create');
      return this.team(project, id);
    }
  }
  rename(project: string, id: string, actor: Actor, value: unknown, expected: unknown) {
    const name = label(value),
      rev = revision(expected);
    return this.tx(() => {
      const team = this.require(project, id, actor, 'members');
      if (team.revision !== rev) throw new InputError('Team changed.', 409);
      if (name === team.name) return team;
      const result = this.db
        .prepare(
          'UPDATE developer_teams SET name=?,revision=revision+1 WHERE project_id=? AND id=? AND revision=?',
        )
        .run(name, project, id, rev);
      if (!result.changes) throw new InputError('Team changed.', 409);
      this.event(project, id, actor, 'rename');
      return this.team(project, id);
    });
  }
  list(project: string, actor: Actor, after: unknown = '', search: unknown = '') {
    this.scope(project, actor);
    if (after !== '') key(after);
    if (typeof search !== 'string' || search.length > 100)
      throw new InputError('Invalid team search.');
    const term = search.trim().toLowerCase();
    const rows = this.db
      .prepare(
        "SELECT t.id,t.name,t.owner,t.revision FROM developer_teams t LEFT JOIN developer_team_members m ON m.project_id=t.project_id AND m.team_id=t.id AND m.principal=? LEFT JOIN developer_team_roles r ON r.project_id=t.project_id AND r.team_id=t.id AND r.id=m.role_id WHERE t.project_id=? AND t.id>? AND (instr(lower(t.id),?)>0 OR instr(lower(t.name),?)>0 OR ?='') AND (?='admin' OR (m.principal IS NOT NULL AND NOT EXISTS(SELECT 1 FROM json_each(r.rules,'$.deny') WHERE value='read' AND r.status='active'))) ORDER BY t.id LIMIT 51",
      )
      .all(actor.id, project, after as string, term, term, term, actor.role) as unknown as Team[];
    return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49]!.id : null };
  }
  detail(project: string, id: string, actor: Actor) {
    const team = this.require(project, id, actor, 'read');
    const members = this.db
      .prepare(
        'SELECT principal,role_id AS roleId FROM developer_team_members WHERE project_id=? AND team_id=? ORDER BY principal LIMIT 201',
      )
      .all(project, id);
    const roles = this.db
      .prepare(
        'SELECT id FROM developer_team_roles WHERE project_id=? AND team_id=? ORDER BY id LIMIT 101',
      )
      .all(project, id)
      .map((row) => this.role(project, id, String(row.id)));
    return { team, members, roles, permissions: this.explain(project, id, actor) };
  }
  accessReview(project: string, id: string, actor: Actor, after: unknown = 0) {
    const team = this.require(project, id, actor, 'members');
    if (typeof after !== 'number' || !Number.isSafeInteger(after) || after < 0)
      throw new InputError('Invalid access review cursor.');
    const members = this.db
      .prepare(
        'SELECT principal,role_id AS roleId FROM developer_team_members WHERE project_id=? AND team_id=? ORDER BY principal LIMIT 201',
      )
      .all(project, id);
    const roles = this.db
      .prepare(
        'SELECT id FROM developer_team_roles WHERE project_id=? AND team_id=? ORDER BY id LIMIT 101',
      )
      .all(project, id)
      .map((row) => this.role(project, id, String(row.id)));
    const invites = this.db
      .prepare(
        "SELECT id,recipient,expires,status FROM developer_team_invites WHERE project_id=? AND team_id=? AND status='pending' AND expires>? ORDER BY id LIMIT 200",
      )
      .all(project, id, this.now());
    const transfers = this.db
      .prepare(
        "SELECT id,target,requester,revision,status FROM developer_team_transfers WHERE project_id=? AND team_id=? AND status='pending' ORDER BY id LIMIT 1",
      )
      .all(project, id);
    const events = this.db
      .prepare(
        'SELECT sequence,actor,action,at FROM developer_team_events WHERE project_id=? AND team_id=? AND sequence>? ORDER BY sequence LIMIT 51',
      )
      .all(project, id, after);
    return {
      schema: 'saplings-team-access-review-v1',
      project,
      team,
      members,
      roles,
      invites,
      transfers,
      events: events.slice(0, 50),
      next: events.length > 50 ? Number(events[49]!.sequence) : null,
      observedAt: this.now(),
    };
  }
  invite(project: string, id: string, actor: Actor, recipientValue: unknown, ttlHours: unknown) {
    const recipient = principal(recipientValue);
    if (
      typeof ttlHours !== 'number' ||
      !Number.isInteger(ttlHours) ||
      ttlHours < 1 ||
      ttlHours > 168
    )
      throw new InputError('Invalid invitation lifetime.');
    return this.tx(() => {
      this.require(project, id, actor, 'invite');
      if (this.member(project, id, recipient)) throw new InputError('Already a member.', 409);
      const active = Number(
        this.db
          .prepare(
            "SELECT count(*) AS n FROM developer_team_invites WHERE project_id=? AND team_id=? AND status='pending' AND expires>?",
          )
          .get(project, id, this.now())?.n,
      );
      if (active >= 200) throw new InputError('Invitation limit reached.', 429);
      if (
        this.db
          .prepare(
            "SELECT 1 FROM developer_team_invites WHERE project_id=? AND team_id=? AND recipient=? AND status='pending' AND expires>?",
          )
          .get(project, id, recipient, this.now())
      )
        throw new InputError('Invitation already pending.', 409);
      const invitationId = randomUUID(),
        token = randomBytes(32).toString('base64url'),
        expires = this.now() + ttlHours * 3600000;
      this.db
        .prepare("INSERT INTO developer_team_invites VALUES(?,?,?,?,?,?,'pending')")
        .run(project, id, invitationId, recipient, digest(token), expires);
      this.event(project, id, actor, 'invite');
      return { id: invitationId, recipient, expires, token };
    });
  }
  decideInvite(
    project: string,
    id: string,
    actor: Actor,
    invitationId: unknown,
    token: unknown,
    decision: unknown,
  ) {
    this.scope(project, actor);
    if (
      typeof token !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      (decision !== 'accept' && decision !== 'reject')
    )
      throw new InputError('Invalid invitation decision.');
    const inviteId = key(invitationId);
    return this.tx(() => {
      this.team(project, id);
      const row = this.db
        .prepare(
          "SELECT recipient FROM developer_team_invites WHERE project_id=? AND team_id=? AND id=? AND digest=? AND recipient=? AND status='pending' AND expires>?",
        )
        .get(project, id, inviteId, digest(token), actor.id, this.now());
      if (!row) throw new InputError('Invitation unavailable.', 409);
      if (decision === 'accept') {
        if (
          Number(
            this.db
              .prepare(
                'SELECT count(*) AS n FROM developer_team_members WHERE project_id=? AND team_id=?',
              )
              .get(project, id)?.n,
          ) >= 200
        )
          throw new InputError('Team member limit reached.', 429);
        if (this.member(project, id, actor.id)) throw new InputError('Already a member.', 409);
        this.db
          .prepare('INSERT INTO developer_team_members(project_id,team_id,principal) VALUES(?,?,?)')
          .run(project, id, actor.id);
        this.bump(project, id);
      }
      this.db
        .prepare(
          'UPDATE developer_team_invites SET status=? WHERE project_id=? AND team_id=? AND id=?',
        )
        .run(decision === 'accept' ? 'accepted' : 'rejected', project, id, inviteId);
      this.event(project, id, actor, 'invite.' + decision);
      return { id: inviteId, status: decision === 'accept' ? 'accepted' : 'rejected' };
    });
  }
  revokeInvite(project: string, id: string, actor: Actor, invitationId: unknown) {
    return this.tx(() => {
      this.require(project, id, actor, 'members');
      const inviteId = key(invitationId);
      const result = this.db
        .prepare(
          "UPDATE developer_team_invites SET status='revoked' WHERE project_id=? AND team_id=? AND id=? AND status='pending'",
        )
        .run(project, id, inviteId);
      if (!result.changes) throw new InputError('Invitation unavailable.', 409);
      this.event(project, id, actor, 'invite.revoke');
      return { id: inviteId, status: 'revoked' };
    });
  }
  remove(project: string, id: string, actor: Actor, targetValue: unknown, expected: unknown) {
    const target = principal(targetValue),
      rev = revision(expected);
    return this.tx(() => {
      const team = this.require(project, id, actor, 'members');
      if (team.revision !== rev) throw new InputError('Team changed.', 409);
      if (team.owner === target) throw new InputError('Cannot remove last owner.', 409);
      if (
        !this.db
          .prepare(
            'DELETE FROM developer_team_members WHERE project_id=? AND team_id=? AND principal=?',
          )
          .run(project, id, target).changes
      )
        throw new InputError('Member not found.', 404);
      this.bump(project, id);
      this.event(project, id, actor, 'member.remove');
      return this.team(project, id);
    });
  }
  requestTransfer(
    project: string,
    id: string,
    actor: Actor,
    targetValue: unknown,
    expected: unknown,
  ) {
    const target = principal(targetValue),
      rev = revision(expected);
    return this.tx(() => {
      const team = this.require(project, id, actor, 'transfer');
      if (
        team.owner !== actor.id ||
        team.revision !== rev ||
        target === actor.id ||
        !this.member(project, id, target)
      )
        throw new InputError('Invalid ownership transfer.', 409);
      this.db
        .prepare(
          "UPDATE developer_team_transfers SET status='cancelled' WHERE project_id=? AND team_id=? AND status='pending'",
        )
        .run(project, id);
      const transferId = randomUUID();
      this.db
        .prepare("INSERT INTO developer_team_transfers VALUES(?,?,?,?,?,?,'pending')")
        .run(project, id, transferId, actor.id, target, rev);
      this.event(project, id, actor, 'transfer.request');
      return { id: transferId, target, revision: rev };
    });
  }
  approveTransfer(
    project: string,
    id: string,
    actor: Actor,
    transferValue: unknown,
    expected: unknown,
  ) {
    this.scope(project, actor);
    const transferId = key(transferValue),
      rev = revision(expected);
    return this.tx(() => {
      const team = this.team(project, id);
      const request = this.db
        .prepare(
          "SELECT requester,target,revision FROM developer_team_transfers WHERE project_id=? AND team_id=? AND id=? AND status='pending'",
        )
        .get(project, id, transferId);
      if (
        !request ||
        request.target !== actor.id ||
        request.requester === actor.id ||
        !['admin', 'editor'].includes(actor.role) ||
        !this.member(project, id, actor.id)
      )
        throw new InputError('Independent eligible target approval required.', 403);
      if (request.requester !== team.owner || request.revision !== rev || team.revision !== rev)
        throw new InputError('Ownership request changed.', 409);
      this.db
        .prepare(
          'UPDATE developer_teams SET owner=?,revision=revision+1 WHERE project_id=? AND id=? AND revision=?',
        )
        .run(actor.id, project, id, rev);
      this.db
        .prepare(
          'UPDATE developer_team_members SET role_id=NULL WHERE project_id=? AND team_id=? AND principal=?',
        )
        .run(project, id, actor.id);
      this.db
        .prepare(
          "UPDATE developer_team_transfers SET status='approved' WHERE project_id=? AND team_id=? AND id=?",
        )
        .run(project, id, transferId);
      this.event(project, id, actor, 'transfer.approve');
      return this.team(project, id);
    });
  }
  createRole(
    project: string,
    id: string,
    actor: Actor,
    roleValue: unknown,
    nameValue: unknown,
    ruleValue: unknown,
  ) {
    const roleId = key(roleValue),
      name = label(nameValue),
      policy = rules(ruleValue);
    return this.tx(() => {
      this.require(project, id, actor, 'roles');
      if (
        Number(
          this.db
            .prepare(
              'SELECT count(*) AS n FROM developer_team_roles WHERE project_id=? AND team_id=?',
            )
            .get(project, id)?.n,
        ) >= 100
      )
        throw new InputError('Role limit reached.', 429);
      if (
        !this.db
          .prepare(
            'INSERT INTO developer_team_roles(project_id,team_id,id,name,rules) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',
          )
          .run(project, id, roleId, name, JSON.stringify(policy)).changes
      )
        throw new InputError('Role already exists.', 409);
      this.event(project, id, actor, 'role.create');
      return this.role(project, id, roleId);
    });
  }
  previewRole(
    project: string,
    id: string,
    actor: Actor,
    roleId: string,
    expected: unknown,
    ruleValue: unknown,
  ) {
    this.require(project, id, actor, 'roles');
    const role = this.role(project, id, roleId),
      rev = revision(expected),
      policy = rules(ruleValue);
    if (role.revision !== rev || role.status !== 'active')
      throw new InputError('Role changed or archived.', 409);
    const affected = this.db
      .prepare(
        'SELECT principal FROM developer_team_members WHERE project_id=? AND team_id=? AND role_id=? ORDER BY principal LIMIT 201',
      )
      .all(project, id, roleId)
      .map((row) => String(row.principal));
    return {
      affected,
      before: { allow: role.allow, deny: role.deny },
      after: policy,
      digest: digest(JSON.stringify([project, id, roleId, rev, policy, affected])),
    };
  }
  updateRole(
    project: string,
    id: string,
    actor: Actor,
    roleId: string,
    expected: unknown,
    ruleValue: unknown,
    reviewDigest: unknown,
  ) {
    return this.tx(() => {
      const preview = this.previewRole(project, id, actor, roleId, expected, ruleValue);
      if (preview.digest !== reviewDigest)
        throw new InputError('Role impact changed; review again.', 409);
      this.db
        .prepare(
          'UPDATE developer_team_roles SET rules=?,revision=revision+1 WHERE project_id=? AND team_id=? AND id=? AND revision=?',
        )
        .run(JSON.stringify(preview.after), project, id, roleId, revision(expected));
      this.event(project, id, actor, 'role.update');
      return this.role(project, id, roleId);
    });
  }
  archiveRole(project: string, id: string, actor: Actor, roleId: string, expected: unknown) {
    return this.tx(() => {
      this.require(project, id, actor, 'roles');
      const role = this.role(project, id, roleId);
      if (role.revision !== revision(expected) || role.status !== 'active')
        throw new InputError('Role changed or archived.', 409);
      if (
        this.db
          .prepare(
            'SELECT 1 FROM developer_team_members WHERE project_id=? AND team_id=? AND role_id=? LIMIT 1',
          )
          .get(project, id, roleId)
      )
        throw new InputError('Active assignments prevent archival.', 409);
      this.db
        .prepare(
          "UPDATE developer_team_roles SET status='archived',revision=revision+1 WHERE project_id=? AND team_id=? AND id=?",
        )
        .run(project, id, roleId);
      this.event(project, id, actor, 'role.archive');
      return this.role(project, id, roleId);
    });
  }
  assign(
    project: string,
    id: string,
    actor: Actor,
    targetValue: unknown,
    roleValue: unknown,
    expected: unknown,
  ) {
    const target = principal(targetValue),
      roleId = roleValue === null ? null : key(roleValue),
      rev = revision(expected);
    return this.tx(() => {
      const team = this.require(project, id, actor, 'roles');
      if (team.revision !== rev || team.owner === target)
        throw new InputError('Team changed or owner assignment denied.', 409);
      if (roleId && this.role(project, id, roleId).status !== 'active')
        throw new InputError('Role archived.', 409);
      if (
        !this.db
          .prepare(
            'UPDATE developer_team_members SET role_id=? WHERE project_id=? AND team_id=? AND principal=?',
          )
          .run(roleId, project, id, target).changes
      )
        throw new InputError('Member not found.', 404);
      this.bump(project, id);
      this.event(project, id, actor, 'role.assign');
      return this.team(project, id);
    });
  }
}
