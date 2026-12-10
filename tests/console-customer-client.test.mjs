import assert from 'node:assert/strict';
import { test } from 'vitest';
import { customerApi } from '../platforms/podium/src/web/customer-api.ts';

test('customer client retries ambiguous failures with the original operation key', async () => {
  const calls = [];
  const api = customerApi('customer-test-token', async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) throw new Error('Connection dropped');
    return Response.json({ ok: true });
  });
  const body = { subject: 'Help' };
  await assert.rejects(api('/requests', body), /Connection dropped/);
  await api('/requests', body);
  await api('/requests', body);
  await api('/overview');
  assert.equal(calls[0].url, '/customer-api/requests');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer customer-test-token');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(
    calls[0].options.headers['Idempotency-Key'],
    calls[1].options.headers['Idempotency-Key'],
  );
  assert.notEqual(
    calls[1].options.headers['Idempotency-Key'],
    calls[2].options.headers['Idempotency-Key'],
  );
  assert.equal(calls[3].options.method, 'GET');
  assert.equal(calls[3].options.headers['Idempotency-Key'], undefined);
});

test('customer client surfaces authorization failures without falling back to console APIs', async () => {
  const api = customerApi('customer-test-token', async () =>
    Response.json({ error: 'Customer authentication required.' }, { status: 401 }),
  );
  await assert.rejects(api('/overview'), { status: 401 });
});
