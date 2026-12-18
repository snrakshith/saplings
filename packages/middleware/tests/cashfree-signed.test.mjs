import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import {
  signedWebhook,
  requireContentType,
  getVerifiedWebhook,
  singletonHeader,
  errorHandler,
  requestContext,
  asyncHandler,
} from '@saplings/middleware';
import { CashfreeAdapter, CashfreeWebhookAdapter } from '../../sdk/dist/payments/cashfree.js';
import { SQLiteStore } from '../../adapters/dist/database/sqlite.js';

test('shared raw capture + actual Cashfree SDK verification and transactional payment receipt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mw-cashfree-')),
    store = new SQLiteStore(join(dir, 'receipt.sqlite'));
  const secret = 'fixture-cashfree-secret'.repeat(3),
    tenant = 'tenant',
    order = 'order-1',
    payment = '12345';
  const gateway = new CashfreeAdapter({
    clientId: 'fixture',
    clientSecret: secret,
    environment: 'sandbox',
    customer: () => ({ id: 'actor', phone: '9000000000' }),
  });
  const webhook = new CashfreeWebhookAdapter(store, gateway);
  let providerReads = 0;
  gateway.fetchPayment = async (id, pid) => {
    assert.equal(id, order);
    assert.equal(pid, payment);
    providerReads++;
    return {
      cf_payment_id: payment,
      order_id: order,
      payment_status: 'SUCCESS',
      is_captured: true,
      payment_amount: 12,
      payment_currency: 'INR',
    };
  };
  await store.put(tenant, 'payment-orders', {
    id: order,
    provider: 'cashfree',
    amountMinor: 1200,
    currency: 'INR',
    status: 'pending',
  });
  const ts = (req) => singletonHeader(req, 'x-webhook-timestamp') ?? '',
    sig = (req) => singletonHeader(req, 'x-webhook-signature') ?? '';
  const app = express();
  app.use(requestContext());
  app.post(
    '/cashfree',
    requireContentType('application/json'),
    signedWebhook({
      maxBytes: 256 * 1024,
      maxAgeMs: 7 * 86400000,
      maxFutureMs: 7 * 86400000,
      timestamp: (req) => Number(ts(req)),
      verify: (bytes, req) => gateway.verifyWebhook(bytes, ts(req), sig(req)),
    }),
    asyncHandler(async (req, res) => {
      const rawBody = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        getVerifiedWebhook(req).bytes,
      );
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(
        JSON.stringify(
          await webhook.execute({
            ctx: { tenantId: tenant, actorId: 'callback' },
            featureId: 'SAAS-050',
            action: 'reconcile',
            input: { rawBody, timestamp: ts(req), signature: sig(req) },
            options: {},
          }),
        ),
      );
    }),
  );
  app.use(errorHandler());
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/cashfree';
    const body = JSON.stringify(
        {
          type: 'PAYMENT_SUCCESS_WEBHOOK',
          data: { order: { order_id: order }, payment: { cf_payment_id: payment } },
        },
        null,
        2,
      ),
      now = String(Date.now());
    const proof = (data, at) =>
      createHmac('sha256', secret).update(at).update(data).digest('base64');
    const callback = (data = body, at = now, signature = proof(data, at)) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-webhook-timestamp': at,
          'x-webhook-signature': signature,
        },
        body: data,
      });
    assert.equal((await callback(body + ' ', now, proof(body, now))).status, 401);
    assert.equal((await callback(body, String(Date.now() - 2 * 86400000))).status, 401);
    assert.equal(providerReads, 0);
    assert.deepEqual(await (await callback()).json(), { processed: true, paymentId: payment });
    assert.deepEqual(await (await callback()).json(), {
      processed: false,
      duplicate: true,
      paymentId: payment,
    });
    assert.equal((await store.list(tenant, 'verified-payments')).length, 1);
    assert.equal((await store.get(tenant, 'payment-orders', order)).status, 'captured');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
