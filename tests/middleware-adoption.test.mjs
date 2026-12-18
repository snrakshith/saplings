import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { withHttpFixture } from '../packages/testing/dist/http.js';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');
const standalone = [
  ['martin/api', 'src/app.ts'],
  ['apps/siza/server', 'src/siza.mjs'],
  ['apps/k12/server', 'src/server.js'],
  ['apps/ecommerce-site/server', 'index.js'],
];
test('MW11 standalone consumers build from shared source, use real request policies and maintain lock contracts', async () => {
  for (const [workspace, entry] of standalone) {
    const pkg = JSON.parse(read(workspace + '/package.json'));
    assert.match(pkg.scripts['build:middleware'], /scripts\/build-standalone-middleware/);
    assert.match(read(workspace + '/' + entry), /generated\/middleware\/dist\/index.js/);
    assert.match(read(workspace + '/' + entry), /app.use\(requestContext\(/);
    if (workspace !== 'martin/api') {
      const lock = JSON.parse(read(workspace + '/package-lock.json'));
      assert.equal(pkg.dependencies['express-rate-limit'], '8.7.6');
      assert.equal(lock.packages['node_modules/express-rate-limit'].version, '8.7.6');
      assert.equal(lock.packages['node_modules/ip-address'].version, '10.7.7');
      for (const dependency of ['typescript', '@types/node']) {
        assert.equal(
          pkg.devDependencies[dependency],
          lock.packages[''].devDependencies[dependency],
        );
        assert.equal(
          pkg.devDependencies[dependency],
          lock.packages['node_modules/' + dependency].version,
        );
      }
    }
    execFileSync(process.execPath, [join(root, 'scripts/build-standalone-middleware.mjs')], {
      cwd: join(root, workspace),
      stdio: 'pipe',
    });
    const shared = await import(
      pathToFileURL(join(root, workspace, 'generated/middleware/dist/index.js')).href
    );
    const app = express();
    app.use(shared.requestContext());
    app.use(shared.noStore());
    app.use(rateLimit({ windowMs: 60000, limit: 100, legacyHeaders: false }));
    app.get(
      '/api/health',
      rateLimit({ windowMs: 60000, limit: 100, legacyHeaders: false }),
      (_req, res) => res.status(401).json({ error: 'unauthorized' }),
    );
    await withHttpFixture(app, async (origin) => {
      const response = await fetch(origin + '/api/health', {
        headers: { 'x-request-id': 'forged' },
      });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.match(response.headers.get('x-request-id'), /^[a-f0-9-]{36}$/);
      assert.notEqual(response.headers.get('x-request-id'), 'forged');
      assert.deepEqual(await response.json(), { error: 'unauthorized' });
    });
  }
}, 60000);

test('Active middleware adoption retains host-owned ingress, identity and audit, without duplicate request ID creation', () => {
  const podium = read('platforms/podium/src/server/app.ts');
  assert.match(podium, /from '@saplings\/middleware'/);
  assert.match(podium, /app.use\(requestContext\(\)\)/);
  const source = read('platforms/podium/src/server/hosting-security.ts');
  assert.match(source, /requestLifecycle\(/);
  assert.doesNotMatch(
    source.slice(
      source.indexOf('export function requestLogs'),
      source.indexOf('export function configureTimeouts'),
    ),
    /randomUUID\(/,
  );
  const lock = read('pnpm-lock.yaml').split('  platforms/podium:')[1].split('\n  platforms/')[0];
  assert.match(
    lock,
    /'@saplings\/middleware':\s+specifier: workspace:\*\s+version: link:\.\.\/\.\.\/packages\/middleware/,
  );
  for (const path of [
    'platforms/podium/src/server/app.ts',
    'platforms/podium/src/server/hosting-security.ts',
    ...standalone.map(([workspace, entry]) => workspace + '/' + entry),
  ]) {
    assert.doesNotMatch(
      read(path),
      /from ['"]@saplings\/(?:harbor|kingsman|miner|backend-quality|frontend-quality|quality-core|quality-contracts|ui-core|search)(?:['"/])/,
    );
  }
  const martin = read('martin/api/src/app.ts');
  assert.match(martin, /cloudCors/);
  assert.match(martin, /serviceCors/);
  const gateway = read('apps/siza/server/src/siza.mjs');
  assert.match(gateway, /safeProxyPath/);
  assert.match(gateway, /getRequestContext\(req\)\.requestId/);
});
