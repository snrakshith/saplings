import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import { createSapling, InMemoryStore } from '@saplings/sdk';
import { onboardingFields, validateOnboardingValues } from '@saplings/types/console';
import { runtimeOnboarding } from '../templates/starter/backend/src/services/onboarding-runtime.ts';

const scope = { projectId: 'portal', tenantId: 'north', environment: 'test' };
const ctx = { tenantId: 'north', actorId: 'author', permissions: ['console:onboarding:read', 'console:onboarding:write', 'flags:read', 'flags:write'] };
const values = { flag: 'checkout', enabled: true, rollout: 25, subject: 'test-user' };
const command = { domain: 'flags', revision: 1, values };

test('shared onboarding field registry validates all eleven domains and rejects extra fields', () => {
  assert.equal(Object.keys(onboardingFields).length, 11);
  for (const [id, fields] of Object.entries(onboardingFields)) {
    const sample = Object.fromEntries(fields.map((field) => [
      field.key, field.initial === '' ? field.type === 'url' ? 'https://example.invalid/hook' : 'Sample' : field.initial,
    ]));
    assert.deepEqual(validateOnboardingValues(id, sample), sample);
    assert.throws(() => validateOnboardingValues(id, { ...sample, unexpected: 'value' }));
  }
  assert.throws(() => validateOnboardingValues('flags', { ...values, rollout: 101 }));
});

test('SDK flag apply and rollback are atomic, replay-safe and revision-fenced; evidence is isolated', async () => {
  const store = new InMemoryStore();
  const app = createSapling({ app: { id: 'portal', environment: 'test' }, providers: { store } });
  try {
    const verify = (input = command, actor = ctx, target = scope) =>
      runtimeOnboarding(app, actor, target, { ...input, action: 'verify' });
    const read = (input = command, actor = ctx, target = scope) =>
      runtimeOnboarding(app, actor, target, { ...input, action: 'evidence' });
    const initial = await verify();
    assert.equal(initial.evidence.flagVersion, null);
    assert.equal((await read()).evidence.stage, 'Draft saved');
    assert.equal((await read({ ...command, revision: 2 })).evidence, null);
    assert.equal((await read({ ...command, values: { ...values, rollout: 30 } })).evidence, null);
    assert.equal((await read(command, { ...ctx, actorId: 'other' })).evidence, null);
    assert.equal((await read(command, ctx, { ...scope, environment: 'development' })).evidence, null);
    const apply = { ...command, action: 'apply', expected: null, operationKey: randomUUID() };
    const first = await runtimeOnboarding(app, ctx, scope, apply);
    assert.ok(first.change.version);
    assert.equal(first.change.replayed, false);
    assert.equal((await runtimeOnboarding(app, ctx, scope, apply)).change.replayed, true);
    assert.equal((await read()).evidence, null);
    assert.equal((await verify()).evidence.stage, 'Verified');
    await assert.rejects(runtimeOnboarding(app, ctx, scope, { ...apply, operationKey: randomUUID() }), { code: 'CONFLICT' });
    const rollback = { ...command, action: 'rollback', expected: first.change.version, operationKey: randomUUID(), priorOperationKey: apply.operationKey };
    assert.equal((await runtimeOnboarding(app, ctx, scope, rollback)).change.version, null);
    assert.equal((await runtimeOnboarding(app, ctx, scope, rollback)).change.replayed, true);
    assert.equal((await verify()).evidence.stage, 'Draft saved');
    await assert.rejects(runtimeOnboarding(app, ctx, { ...scope, environment: 'production' }, apply));
    await assert.rejects(runtimeOnboarding(app, { ...ctx, permissions: ['console:onboarding:read', 'flags:read'] }, scope, apply));
    await assert.rejects(runtimeOnboarding(app, { ...ctx, tenantId: 'other' }, scope, command));
    const second = await runtimeOnboarding(app, ctx, scope, { ...apply, operationKey: randomUUID() });
    await app.flags.set(ctx, { key: values.flag, enabled: false, rollout: 10 });
    await assert.rejects(runtimeOnboarding(app, ctx, scope, { ...rollback, expected: second.change.version, operationKey: randomUUID() }), { code: 'CONFLICT' });
  } finally {
    await app.lifecycle.close();
  }
});
