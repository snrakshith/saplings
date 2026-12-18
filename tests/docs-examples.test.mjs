import { test } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Gateway, validateGatewayConfig } from '@saplings/sdk/harbor';

function snippet(page, language, contains) {
  const source = readFileSync('docs/sites/' + page + '.mdx', 'utf8');
  const blocks = [...source.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)];
  const matches = blocks.filter(([, lang, code]) => lang === language && code.includes(contains));
  assert.equal(matches.length, 1, 'Expected one matching snippet: ' + page + ' / ' + contains);
  return matches[0][2];
}

function runSnippet(code, filename, fixtures = {}) {
  // Keep the temporary module under the workspace so bare npm imports resolve normally.
  const directory = mkdtempSync(join(process.cwd(), '.docs-example-'));
  try {
    for (const [name, content] of Object.entries(fixtures))
      writeFileSync(join(directory, name), content);
    writeFileSync(join(directory, filename), code);
    return execFileSync(process.execPath, [filename], {
      cwd: directory,
      encoding: 'utf8',
      timeout: 15_000,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('published SDK quickstart snippet creates and reads its project', () => {
  const output = runSnippet(snippet('quickstart', 'ts', 'sdk.projects.create'), 'quickstart.mts');
  assert.match(output, /First project/);
});

test('Kingsman tutorial realm and metadata example execute together', () => {
  const page = 'guides/kingsman-oidc';
  const realm = snippet(page, 'json', '"RealmConfig"');
  const output = runSnippet(snippet(page, 'js', 'identity.discovery()'), 'inspect.mjs', {
    'realm.json': realm,
  });
  assert.match(output, /RS256/);
  assert.match(output, /https:\/\/localhost\/realms\/demo/);
});

test('gateway identity tutorial executes signer, verifier and replay rejection', () => {
  const output = runSnippet(
    snippet('guides/gateway-identity', 'ts', 'Replay rejected'),
    'assertions.mts',
  );
  assert.match(output, /user-1/);
  assert.match(output, /Replay rejected/);
});

test('Harbor tutorial config routes requests and enforces its rate window', async () => {
  const config = JSON.parse(snippet('guides/harbor-routing', 'json', '"GatewayConfig"'));
  const api = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ orders: [{ id: 'order-1' }] }));
  });
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  const target = '127.0.0.1:' + api.address().port;
  config.spec.upstreams[0].targets[0].target = target;
  let gateway;
  try {
    gateway = new Gateway(validateGatewayConfig(config), { allowedUpstreamHosts: [target] });
    const port = await gateway.listen(0, '127.0.0.1');
    const base = 'http://127.0.0.1:' + port;
    const first = await fetch(base + '/api/orders');
    assert.equal(first.status, 200);
    assert.equal((await first.json()).orders[0].id, 'order-1');
    assert.equal((await fetch(base + '/api/unknown')).status, 404);
    assert.equal((await fetch(base + '/api/orders', { method: 'POST' })).status, 404);
    for (let n = 0; n < 2; n++) {
      const response = await fetch(base + '/api/orders');
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }
    const denied = await fetch(base + '/api/orders');
    assert.equal(denied.status, 429);
    assert.ok(denied.headers.get('retry-after'));
    await denied.arrayBuffer();
  } finally {
    await gateway?.close();
    await new Promise((resolve) => api.close(resolve));
  }
});
