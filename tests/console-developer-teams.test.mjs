import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'vitest';
import { DeveloperTeams } from '../platforms/podium/src/server/teams/developer-teams.ts';

const grant = (id, role = 'editor', projects = ['alpha'], environments = ['shared']) => ({
  id,
  role,
  projects,
  environments,
});
const owner = grant('owner'),
  member = grant('member'),
  viewer = grant('viewer', 'viewer'),
  foreign = grant('foreign', 'editor', ['beta']);
const allowInvite = { allow: ['invite'], deny: [] };
function setup(run) {
  const dir = mkdtempSync(join(tmpdir(), 'developer-teams-')),
    path = join(dir, 'test.db');
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE projects(id TEXT PRIMARY KEY); INSERT INTO projects VALUES('alpha'),('beta');",
  );
  let now = 100000;
  const teams = new DeveloperTeams(db, () => now);
  const create = () => teams.create('alpha', owner, { id: 'platform', name: 'Platform' });
  const add = (actor) => {
    const invite = teams.invite('alpha', 'platform', owner, actor.id, 1);
    teams.decideInvite('alpha', 'platform', actor, invite.id, invite.token, 'accept');
    return invite;
  };
  try {
    return run({
      teams,
      db,
      path,
      create,
      add,
      advance: () => {
        now += 3600001;
      },
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
test('024 stable team identity and owner metadata', () =>
  setup(({ teams, create }) => {
    const team = create();
    assert.deepEqual(
      { ...team },
      { id: 'platform', name: 'Platform', owner: 'owner', revision: 1 },
    );
    assert.equal(teams.detail('alpha', 'platform', owner).members[0].principal, 'owner');
    assert.throws(create, /already exists/);
  }));
test('025 bounded team list and project authorization', () =>
  setup(({ teams, create }) => {
    create();
    assert.throws(() => teams.create('alpha', viewer, { id: 'no', name: 'No' }), /editor/);
    assert.throws(() => teams.list('alpha', foreign), /denied/);
    assert.throws(
      () => teams.list('alpha', grant('owner', 'editor', ['alpha'], ['production'])),
      /denied/,
    );
    assert.equal(teams.list('alpha', member).items.length, 0);
    for (let i = 0; i < 52; i++)
      teams.create('alpha', owner, { id: 't' + i.toString().padStart(2, '0'), name: 'Team' });
    const first = teams.list('alpha', owner);
    assert.equal(first.items.length, 50);
    assert.equal(teams.list('alpha', owner, first.next).items.length, 3);
  }));
test('026 scoped expiring invite stores only digest', () =>
  setup(({ teams, db, create, advance }) => {
    create();
    const invite = teams.invite('alpha', 'platform', owner, member.id, 1);
    assert.equal(invite.expires, 3700000);
    assert.notEqual(
      db.prepare('SELECT digest FROM developer_team_invites').get().digest,
      invite.token,
    );
    assert.throws(() => teams.invite('alpha', 'platform', owner, member.id, 1), /pending/);
    advance();
    assert.throws(
      () => teams.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'accept'),
      /unavailable/,
    );
  }));
test('027 recipient-bound accept/reject and replay', () =>
  setup(({ teams, create, add }) => {
    create();
    const invite = teams.invite('alpha', 'platform', owner, member.id, 1);
    assert.throws(
      () => teams.decideInvite('alpha', 'platform', viewer, invite.id, invite.token, 'accept'),
      /unavailable/,
    );
    assert.throws(
      () => teams.decideInvite('alpha', 'platform', foreign, invite.id, invite.token, 'accept'),
      /denied/,
    );
    assert.equal(
      teams.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'reject').status,
      'rejected',
    );
    assert.throws(
      () => teams.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'accept'),
      /unavailable/,
    );
    add(member);
    assert.equal(teams.list('alpha', member).items.length, 1);
  }));
test('028 revoke prevents redemption', () =>
  setup(({ teams, create }) => {
    create();
    const invite = teams.invite('alpha', 'platform', owner, member.id, 1);
    assert.equal(teams.revokeInvite('alpha', 'platform', owner, invite.id).status, 'revoked');
    assert.throws(
      () => teams.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'accept'),
      /unavailable/,
    );
  }));
test('029 membership never expands outer Console grant', () =>
  setup(({ teams, create, add }) => {
    create();
    add(viewer);
    teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite);
    teams.assign('alpha', 'platform', owner, viewer.id, 'inviter', 2);
    assert.deepEqual(teams.explain('alpha', 'platform', viewer).effective, ['read']);
    assert.throws(() => teams.invite('alpha', 'platform', viewer, member.id, 1), /denied/);
    assert.throws(
      () => teams.explain('alpha', 'platform', grant('viewer', 'viewer', ['beta'])),
      /denied/,
    );
  }));
test('030 last owner removal denied, stale member removal rejected', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    assert.throws(() => teams.remove('alpha', 'platform', owner, owner.id, 2), /last owner/);
    assert.throws(() => teams.remove('alpha', 'platform', owner, member.id, 1), /changed/);
    assert.equal(teams.remove('alpha', 'platform', owner, member.id, 2).revision, 3);
    assert.equal(teams.list('alpha', member).items.length, 0);
  }));
test('031 ownership transfer independent target and revision fence', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    let request = teams.requestTransfer('alpha', 'platform', owner, member.id, 2);
    assert.throws(
      () => teams.approveTransfer('alpha', 'platform', owner, request.id, 2),
      /Independent/,
    );
    add(viewer);
    assert.throws(
      () => teams.approveTransfer('alpha', 'platform', member, request.id, 2),
      /changed/,
    );
    request = teams.requestTransfer('alpha', 'platform', owner, member.id, 3);
    assert.equal(
      teams.approveTransfer('alpha', 'platform', member, request.id, 3).owner,
      member.id,
    );
    assert.throws(() => teams.remove('alpha', 'platform', owner, viewer.id, 4), /denied/);
  }));
test('032 custom roles constrain permission names and labels', () =>
  setup(({ teams, create }) => {
    create();
    assert.throws(
      () =>
        teams.createRole('alpha', 'platform', owner, 'bad', 'Bad', { allow: ['roles'], deny: [] }),
      /Unsupported/,
    );
    assert.throws(
      () => teams.createRole('alpha', 'platform', owner, 'bad', 'x'.repeat(101), allowInvite),
      /name/,
    );
    assert.equal(
      teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite).revision,
      1,
    );
  }));
test('033 role update requires exact impact preview and revision, records audit', () =>
  setup(({ teams, db, create, add }) => {
    create();
    add(member);
    teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite);
    const rule = { allow: [], deny: ['invite'] };
    const before = teams.previewRole('alpha', 'platform', owner, 'inviter', 1, rule);
    teams.assign('alpha', 'platform', owner, member.id, 'inviter', 2);
    assert.throws(
      () => teams.updateRole('alpha', 'platform', owner, 'inviter', 1, rule, before.digest),
      /review again/,
    );
    const after = teams.previewRole('alpha', 'platform', owner, 'inviter', 1, rule);
    assert.deepEqual(after.affected, [member.id]);
    assert.equal(
      teams.updateRole('alpha', 'platform', owner, 'inviter', 1, rule, after.digest).revision,
      2,
    );
    assert.throws(
      () => teams.updateRole('alpha', 'platform', owner, 'inviter', 1, rule, after.digest),
      /changed/,
    );
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM developer_team_events WHERE action='role.update'").get()
        .n,
      1,
    );
  }));
test('034 role archival blocked until unassigned', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite);
    teams.assign('alpha', 'platform', owner, member.id, 'inviter', 2);
    assert.throws(() => teams.archiveRole('alpha', 'platform', owner, 'inviter', 1), /assignments/);
    teams.assign('alpha', 'platform', owner, member.id, null, 3);
    assert.equal(teams.archiveRole('alpha', 'platform', owner, 'inviter', 1).status, 'archived');
    assert.throws(
      () => teams.assign('alpha', 'platform', owner, member.id, 'inviter', 4),
      /archived/,
    );
  }));
test('035 assignment never grants role administration to delegated members', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite);
    teams.assign('alpha', 'platform', owner, member.id, 'inviter', 2);
    assert.deepEqual(teams.explain('alpha', 'platform', member).effective, ['read', 'invite']);
    assert.throws(() => teams.assign('alpha', 'platform', member, member.id, null, 3), /denied/);
    assert.throws(() => teams.assign('alpha', 'platform', owner, owner.id, 'inviter', 3), /owner/);
    assert.throws(
      () => teams.createRole('alpha', 'platform', member, 'elevate', 'Elevate', allowInvite),
      /denied/,
    );
  }));
test('036 explicit deny overrides inherited and custom allow', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    teams.createRole('alpha', 'platform', owner, 'denied', 'Denied', {
      allow: ['read', 'invite'],
      deny: ['read', 'invite'],
    });
    teams.assign('alpha', 'platform', owner, member.id, 'denied', 2);
    assert.deepEqual(teams.explain('alpha', 'platform', member).effective, []);
    assert.equal(teams.list('alpha', member).items.length, 0);
    assert.throws(() => teams.detail('alpha', 'platform', member), /denied/);
  }));
test('037 explain separates direct scope, inheritance, allow and deny', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    teams.createRole('alpha', 'platform', owner, 'inviter', 'Inviter', allowInvite);
    teams.assign('alpha', 'platform', owner, member.id, 'inviter', 2);
    const result = teams.explain('alpha', 'platform', member);
    assert.deepEqual(result.inherited, ['read']);
    assert.deepEqual(result.allow, ['invite']);
    assert.deepEqual(result.deny, []);
    assert.ok(result.direct.includes('roles'));
    assert.ok(!result.effective.includes('roles'));
  }));
test('047 invitation acceptance serialized across independent connections', () =>
  setup(({ teams, db, path, create }) => {
    create();
    const invite = teams.invite('alpha', 'platform', owner, member.id, 1);
    const second = new DatabaseSync(path);
    second.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
    try {
      const peer = new DeveloperTeams(second, () => 100000);
      assert.equal(
        peer.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'accept').status,
        'accepted',
      );
      assert.throws(
        () => teams.decideInvite('alpha', 'platform', member, invite.id, invite.token, 'accept'),
        /unavailable/,
      );
      assert.equal(
        db
          .prepare('SELECT count(*) AS n FROM developer_team_members WHERE principal=?')
          .get(member.id).n,
        1,
      );
    } finally {
      second.close();
    }
  }));
test('046 delegated editor cannot create admin equivalent or bypass membership', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    assert.throws(
      () =>
        teams.createRole('alpha', 'platform', member, 'admin', 'Admin', {
          allow: ['read', 'roles'],
          deny: [],
        }),
      /Unsupported/,
    );
    assert.throws(
      () => teams.createRole('alpha', 'platform', member, 'delegate', 'Delegate', allowInvite),
      /denied/,
    );
    assert.throws(() => teams.remove('alpha', 'platform', member, owner.id, 2), /denied/);
    assert.throws(() => teams.requestTransfer('alpha', 'platform', member, owner.id, 2), /denied/);
    assert.throws(() => teams.list('alpha', grant('member', 'editor', ['beta'])), /denied/);
  }));

test('rename preserves stable ownership, rejects stale revision and writes audit evidence', () =>
  setup(({ teams, create, add }) => {
    create();
    add(member);
    const before = teams.detail('alpha', 'platform', owner);
    assert.throws(
      () => teams.rename('alpha', 'platform', member, 'New', before.team.revision),
      /denied/,
    );
    assert.throws(
      () => teams.rename('alpha', 'platform', foreign, 'New', before.team.revision),
      /denied/,
    );
    const renamed = teams.rename('alpha', 'platform', owner, 'New', before.team.revision);
    assert.equal(renamed.id, before.team.id);
    assert.equal(renamed.owner, before.team.owner);
    assert.equal(renamed.revision, before.team.revision + 1);
    assert.deepEqual(teams.detail('alpha', 'platform', owner).members, before.members);
    assert.throws(
      () => teams.rename('alpha', 'platform', owner, 'Stale', before.team.revision),
      /changed/,
    );
    assert.ok(
      teams.accessReview('alpha', 'platform', owner).events.some((e) => e.action === 'rename'),
    );
  }));
