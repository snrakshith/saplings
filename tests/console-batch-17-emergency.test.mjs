import { test } from 'vitest';
import assert from 'node:assert/strict';
import { ConsoleStore } from '../platforms/podium/src/server/store.ts';
test('emergency access independently approved, single redemption, scoped and revocable', () => {
  const store = new ConsoleStore(':memory:');
  try {
    store.addProject({ id: 'alpha', name: 'Alpha' });
    const request = {
        id: 'sso:requester',
        role: 'viewer',
        projects: ['alpha'],
        environments: ['development'],
      },
      approve = {
        id: 'sso:approver',
        role: 'operator',
        projects: ['alpha'],
        environments: ['development'],
      },
      allow = ['sso:approver'],
      service = store.managedGrants;
    const pending = service.requestEmergency(request, 'alpha', 'development', 'Incident fixture');
    assert.throws(() => service.approveEmergency(request, pending.id, allow));
    assert.throws(() => service.redeemEmergency(request, pending.id));
    assert.throws(() =>
      service.approveEmergency({ ...approve, environments: ['production'] }, pending.id, allow),
    );
    service.approveEmergency(approve, pending.id, allow);
    const issued = service.redeemEmergency(request, pending.id);
    assert.equal(issued.grant.expiresAt - issued.grant.createdAt, 3600000);
    assert.deepEqual(issued.grant.projects, ['alpha']);
    assert.deepEqual(issued.grant.environments, ['development']);
    assert.match(service.authenticate('Bearer ' + issued.token).id, /^emergency:/);
    assert.throws(() => service.redeemEmergency(request, pending.id));
    assert.ok(!JSON.stringify(service.emergencyList(request, allow)).includes(issued.token));
    service.revokeEmergency(request, pending.id, allow);
    assert.equal(service.authenticate('Bearer ' + issued.token), undefined);
  } finally {
    store.close();
  }
});
