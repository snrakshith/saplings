import assert from 'node:assert/strict';
import { verify } from 'node:crypto';
import { test } from 'vitest';
import {
  createSdkFixture,
  createPlatformFixture,
  seedAnalytics,
  createConfigFixture,
} from './index.mjs';

test('fixture payments recover an ambiguous order and reconcile an independently seeded capture', async () => {
  const f = createSdkFixture();
  try {
    const ctx = f.context('fixture-alpha', 'operator', ['payments:write', 'payments:reconcile']);
    const order = {
      amountMinor: 1200,
      currency: 'INR',
      reference: 'fixture-ref',
      idempotencyKey: 'fixture-order',
    };
    f.faults.arm('payment.order', 'after');
    await assert.rejects(f.sdk.payments.createOrder(ctx, order), /Simulated/);
    await assert.rejects(f.sdk.payments.createOrder(ctx, order));
    const recovered = await f.sdk.payments.recoverOrder(ctx, order);
    assert.deepEqual(await f.sdk.payments.createOrder(ctx, order), recovered);
    const paymentId = f.capture(ctx.tenantId, recovered.id);
    const result = await f.sdk.payments.reconcilePayment(ctx, { orderId: recovered.id, paymentId });
    assert.equal(result.processed, true);
    const duplicate = await f.sdk.payments.reconcilePayment(ctx, {
      orderId: recovered.id,
      paymentId,
    });
    assert.equal(duplicate.duplicate, true);
    await assert.rejects(
      f.sdk.payments.reconcilePayment(
        { ...ctx, tenantId: 'fixture-beta' },
        { orderId: recovered.id, paymentId },
      ),
    );
    await assert.rejects(f.sdk.payments.createOrder(ctx, { ...order, amountMinor: 1300 }));
  } finally {
    await f.close();
  }
});

test('fixture notification, token revocation, telemetry, storage and webhook boundaries', async () => {
  const f = createSdkFixture();
  try {
    const ctx = f.context('fixture-alpha', 'operator', [
      'storage:read',
      'storage:write',
      'storage:delete',
    ]);
    f.faults.arm('notification.send');
    const message = { channel: 'email', to: 'fixture@example.invalid', body: 'fixture' };
    await assert.rejects(f.sdk.notifications.send(ctx, message), /Simulated/);
    assert.equal(f.receipts(ctx.tenantId).length, 0);
    await f.sdk.notifications.send(ctx, message);
    assert.equal(f.receipts(ctx.tenantId).length, 1);
    assert.equal(f.receipts('fixture-beta').length, 0);
    const token = f.issueToken({
      tenantId: ctx.tenantId,
      userId: 'user',
      roles: [],
      permissions: [],
    });
    assert.equal(
      (await f.providers.authentication.verifyAccessToken(token)).tenantId,
      ctx.tenantId,
    );
    f.revokeToken(token);
    assert.equal(await f.providers.authentication.verifyAccessToken(token), undefined);
    await f.sdk.telemetry.log('info', 'fixture-event', { private: 'not recorded' });
    assert.equal(f.telemetryEvents()[0].event, 'fixture-event');
    assert.ok(!JSON.stringify(f.telemetryEvents()).includes('not recorded'));
    for (const key of ['reports/a', 'reports/b', 'reports/c'])
      await f.sdk.storage.upload(ctx, { key, data: new Uint8Array([1]) });
    const first = await f.sdk.storage.page(ctx, 'reports/', 2);
    assert.equal(first.items.length, 2);
    const last = await f.sdk.storage.page(ctx, 'reports/', 2, first.next);
    assert.equal(last.items.length, 1);
    await assert.rejects(
      f.sdk.storage.page({ ...ctx, tenantId: 'fixture-beta' }, 'reports/', 2, first.next),
    );
    f.faults.arm('storage.delete');
    await assert.rejects(f.sdk.storage.delete(ctx, 'reports/a'), /Simulated/);
    assert.ok(await f.sdk.storage.download(ctx, 'reports/a'));
    await f.sdk.storage.delete(ctx, 'reports/a');
    assert.equal(await f.sdk.storage.download(ctx, 'reports/a'), undefined);
    const payload = '{"id":"fixture-webhook"}';
    const secret = 'fixture-webhook-only-secret';
    const signed = f.sdk.webhooks.sign(payload, secret);
    assert.ok(f.sdk.webhooks.verify(payload, secret, signed.timestamp, signed.signature));
    assert.equal(
      f.sdk.webhooks.verify(payload + ' ', secret, signed.timestamp, signed.signature),
      false,
    );
  } finally {
    await f.close();
  }
});

test('fixture analytics and remote config exercise actual canonical services', async () => {
  const f = createSdkFixture();
  try {
    const ctx = f.context();
    await seedAnalytics(f.sdk, ctx);
    assert.deepEqual(await f.sdk.analytics.funnel(ctx, { steps: ['signup', 'activated'] }), [
      { step: 'signup', users: 3 },
      { step: 'activated', users: 2 },
    ]);
    assert.equal((await f.sdk.analytics.count(f.context('fixture-beta'), {})).total, 0);
    const config = createConfigFixture(f.sdk.store);
    const scope = {
      tenantId: ctx.tenantId,
      projectId: 'fixture-portal',
      environment: 'development',
    };
    const author = { ...scope, actorId: 'author', permissions: ['config:edit', 'config:review'] };
    const reviewer = { ...scope, actorId: 'reviewer', permissions: ['config:review'] };
    const draft = await config.saveDraft(author, 'launch', { enabled: true }, 0);
    await config.submit(author, 'launch', draft.number);
    await assert.rejects(config.approve(author, 'launch', draft.number));
    await config.approve(reviewer, 'launch', draft.number);
    assert.equal((await config.read(scope, 'launch', 'signed-in')).value.enabled, true);
    assert.equal(
      await config.read({ ...scope, tenantId: 'fixture-beta' }, 'launch', 'signed-in'),
      undefined,
    );
  } finally {
    await f.close();
  }
});

test('platform fixture uses canonical deployment, Infisical and evidence contracts without network', async () => {
  const f = createPlatformFixture();
  try {
    const workload = {
      name: 'api',
      namespace: 'fixture-app',
      environment: 'development',
      image: 'registry.example.invalid/api@sha256:' + 'a'.repeat(64),
      port: 3000,
      healthPath: '/health',
    };
    f.deployment.failAfterApply(true);
    await assert.rejects(f.deployment.provider.apply(f.target, workload, 'fixture-operation'));
    assert.equal(await f.deployment.provider.matches(f.target, workload), true);
    await f.deployment.provider.apply(f.target, workload, 'fixture-operation');
    assert.equal(f.deployment.applyCount, 1);
    f.deployment.drift(f.target);
    assert.equal(await f.deployment.provider.matches(f.target, workload), false);
    assert.equal((await f.infisical(f.target)).available, true);
    f.rotateFixture();
    assert.equal((await f.infisical(f.target)).conditions[0].status, 'False');
    f.reconcileFixture();
    assert.equal((await f.infisical(f.target)).conditions[0].status, 'True');
    f.faults.arm('secrets.observe');
    assert.equal((await f.infisical(f.target)).available, false);
    const evidence = await f.evidence('123', f.commit, '1');
    assert.equal(evidence.artifacts[0].digest, f.artifactDigest);
    assert.equal(evidence.artifactContentsVerified, false);
    await assert.rejects(f.evidence('123', 'b'.repeat(40), '1'));
    const sample = f.signedSample();
    assert.ok(verify(null, sample.payload, sample.publicKey, sample.signature));
    assert.equal(verify(null, Buffer.from('tampered'), sample.publicKey, sample.signature), false);
  } finally {
    await f.close();
  }
});
