import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { request } from 'node:https';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import {
  privatePeerAllowlist,
  trustedEdgeHeaders,
  privateTlsEdgeSettings,
  createPrivateTlsEdge,
} from '../dist/server/private-tls-edge.js';
const origin = 'https://console.internal.example.invalid',
  host = new URL(origin).host;
const listen = async (s) => {
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return s.address().port;
};
const close = async (s) => {
  if (s?.listening) {
    s.closeAllConnections();
    s.close();
    await once(s, 'close');
  }
};
test('CIDR and forwarding policy', () => {
  const allowed = privatePeerAllowlist(['10.4.0.0/16', '172.20.4.0/24', '127.0.0.1/32']);
  assert.equal(allowed('::ffff:10.4.1.2'), true);
  assert.equal(allowed('172.20.4.5'), true);
  assert.equal(allowed('10.5.1.2'), false);
  assert.equal(allowed('198.51.100.10'), false);
  for (const input of [[], ['0.0.0.0/0'], ['8.8.8.0/24'], ['10.4.1.2/16'], ['10.0.0.0/7']])
    assert.throws(() => privatePeerAllowlist(input));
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
test('real verified TLS and loopback reverse proxy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'saplings-edge-')),
    certPath = join(dir, 'cert.pem'),
    keyPath = join(dir, 'key.pem');
  let backend, edge, denied;
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=' + host,
        '-addext',
        'subjectAltName=DNS:' + host,
        '-keyout',
        keyPath,
        '-out',
        certPath,
      ],
      { stdio: 'ignore' },
    );
    let calls = 0;
    backend = createServer((req, res) => {
      calls++;
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        res.writeHead(201, {
          'content-type': 'application/json',
          'set-cookie': ['a=1; Secure; HttpOnly', 'b=2; Secure'],
          'x-forwarded-for': 'ignored',
        });
        res.end(JSON.stringify({ headers: req.headers, body, path: req.url }));
      });
    });
    const port = await listen(backend),
      env = {
        SAPLINGS_CONSOLE_PRIVATE_TLS_EDGE: '1',
        SAPLINGS_CONSOLE_TLS_CERT: certPath,
        SAPLINGS_CONSOLE_TLS_KEY: keyPath,
        SAPLINGS_CONSOLE_PRIVATE_TLS_PEERS: '["127.0.0.1/32"]',
      };
    assert.throws(
      () =>
        privateTlsEdgeSettings(
          env,
          { origin: 'https://foreign.invalid', proxies: ['127.0.0.1'] },
          port,
        ),
      /certificate/,
    );
    assert.throws(() => privateTlsEdgeSettings(env, { origin, proxies: ['::1'] }, port), /proxy/);
    const settings = privateTlsEdgeSettings(env, { origin, proxies: ['127.0.0.1'] }, port);
    edge = createPrivateTlsEdge(settings, port);
    const edgePort = await listen(edge);
    const call = (p, headers = {}, body = '') =>
      new Promise((resolve, reject) => {
        const req = request(
          {
            hostname: '127.0.0.1',
            port: p,
            servername: host,
            ca: readFileSync(certPath),
            rejectUnauthorized: true,
            method: body ? 'POST' : 'GET',
            path: '/api/session?test=1',
            headers: { host, ...headers },
          },
          (res) => {
            let raw = '';
            res.on('data', (c) => (raw += c));
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw }));
          },
        );
        req.on('error', reject);
        req.end(body);
      });
    const result = await call(
      edgePort,
      {
        'x-forwarded-for': '203.0.113.1',
        'x-forwarded-proto': 'http',
        forwarded: 'for=foreign',
        cookie: 'fixture=ok',
        'content-type': 'application/json',
      },
      '{"ok":true}',
    );
    assert.equal(result.status, 201);
    const observed = JSON.parse(result.raw);
    assert.equal(observed.headers['x-forwarded-for'], '127.0.0.1');
    assert.equal(observed.headers['x-forwarded-proto'], 'https');
    assert.equal(observed.headers.forwarded, undefined);
    assert.equal(observed.headers.cookie, 'fixture=ok');
    assert.equal(observed.body, '{"ok":true}');
    assert.equal(observed.path, '/api/session?test=1');
    assert.equal(result.headers['set-cookie'].length, 2);
    assert.equal(result.headers['x-forwarded-for'], undefined);
    assert.equal((await call(edgePort, { host: 'foreign.invalid' })).status, 400);
    assert.equal(calls, 1);
    denied = createPrivateTlsEdge(
      { ...settings, peer: privatePeerAllowlist(['10.0.0.0/8']) },
      port,
    );
    assert.equal((await call(await listen(denied))).status, 403);
    assert.equal(calls, 1);
    await close(backend);
    assert.equal((await call(edgePort)).status, 502);
  } finally {
    await close(denied);
    await close(edge);
    await close(backend);
    rmSync(dir, { recursive: true, force: true });
  }
});
