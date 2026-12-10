import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  privatePeerAllowlist,
  trustedEdgeHeaders,
} from '../platforms/podium/src/server/private-tls-edge.ts';
const origin = 'https://console.internal.example.invalid',
  host = new URL(origin).host;
const req = {
  url: '/api/session',
  method: 'GET',
  rawHeaders: ['Host', host],
  headers: {
    host,
    'x-forwarded-for': '198.51.100.10',
    'x-forwarded-proto': 'http',
    'x-forwarded-host': 'foreign.invalid',
    forwarded: 'for=foreign',
    connection: 'x-remove',
    'x-remove': 'secret',
    cookie: 'session=fixture',
  },
};
test('TLS edge uses only actual private peers and exact host', () => {
  const allowed = privatePeerAllowlist(['10.4.0.0/16', '172.20.4.0/24', '127.0.0.1/32']);
  assert.equal(allowed('::ffff:10.4.1.2'), true);
  assert.equal(allowed('172.20.4.5'), true);
  assert.equal(allowed('10.5.1.2'), false);
  assert.equal(allowed('198.51.100.10'), false);
  for (const input of [[], ['0.0.0.0/0'], ['8.8.8.0/24'], ['10.4.1.2/16'], ['10.0.0.0/7']])
    assert.throws(() => privatePeerAllowlist(input));
  const clean = trustedEdgeHeaders(req, '::ffff:10.4.1.2', origin);
  assert.equal(clean['x-forwarded-for'], '10.4.1.2');
  assert.equal(clean['x-forwarded-host'], host);
  assert.equal(clean['x-forwarded-proto'], 'https');
  assert.equal(clean.cookie, 'session=fixture');
  for (const name of ['connection', 'forwarded', 'x-remove']) assert.equal(clean[name], undefined);
  for (const invalid of [
    { ...req, url: 'https://foreign.invalid/' },
    { ...req, url: '//foreign.invalid/' },
    { ...req, headers: { ...req.headers, host: 'foreign.invalid' } },
    { ...req, rawHeaders: ['Host', host, 'Host', host] },
    { ...req, method: 'CONNECT' },
  ])
    assert.throws(() => trustedEdgeHeaders(invalid, '10.4.1.2', origin));
});
