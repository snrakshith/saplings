import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'vitest';
import { build } from 'vite';
import { BACKEND_SUITES, FRONTEND_SUITES, defineQualityConfig } from '@saplings/quality';
import { QualityOrchestrator } from '@saplings/quality/core';
import { registerBackend } from '@saplings/quality/backend';
import { registerFrontend } from '@saplings/quality/frontend';
import { createNodeDiagnostics } from '@saplings/quality/node-diagnostics';
import { createNodeDiagnostics as sharedDiagnostics } from '@saplings/observability';

test('quality owns all 32 suites and reuses the observability implementation', () => {
  const runner = new QualityOrchestrator();
  registerBackend(runner);
  registerFrontend(runner);
  assert.deepEqual(
    [...runner.list()].sort(),
    [
      ...BACKEND_SUITES.map((id) => `backend:${id}`),
      ...FRONTEND_SUITES.map((id) => `frontend:${id}`),
    ].sort(),
  );
  assert.equal(runner.list().length, 32);
  assert.equal(createNodeDiagnostics, sharedDiagnostics);
  assert.equal(defineQualityConfig({ name: 'test', environment: 'local' }).name, 'test');
});

test('quality has one manifest, no retired package dependencies and explicit runtime boundaries', () => {
  const manifest = JSON.parse(readFileSync('packages/quality/package.json', 'utf8'));
  assert.equal(manifest.name, '@saplings/quality');
  assert.ok(!manifest.peerDependencies?.['@saplings/sdk']);
  const retired = [
    'backend-quality',
    'frontend-quality',
    'quality-core',
    'quality-contracts',
    'quality-browser-runtime',
    'quality-node-diagnostics',
  ];
  for (const name of retired) {
    assert.ok(!existsSync('packages/' + name));
    assert.ok(!Object.hasOwn(manifest.dependencies, '@saplings/' + name));
  }
  for (const key of ['./core', './backend', './frontend', './node-diagnostics']) {
    assert.deepEqual(Object.keys(manifest.exports[key]), ['node']);
  }
  for (const key of ['.', './browser', './react']) assert.ok(manifest.exports[key].default);
});

test('browser bundle can use contracts, Web Vitals and React without pulling Node runners', async () => {
  const entry = '\0quality-browser-entry';
  const outputs = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, rollupOptions: { input: entry } },
    plugins: [
      {
        name: 'quality-browser-fixture',
        resolveId(id) {
          if (id === entry) return id;
        },
        load(id) {
          if (id === entry)
            return `
          import { defineQualityConfig, BACKEND_SUITES } from '@saplings/quality';
          import { startFrontendObservability } from '@saplings/quality/browser';
          import { SaplingProfiler } from '@saplings/quality/react';
          window.qualityFixture = { defineQualityConfig, BACKEND_SUITES, startFrontendObservability, SaplingProfiler };
        `;
        },
      },
    ],
    root: resolve('.'),
  });
  const chunks = (Array.isArray(outputs) ? outputs : [outputs]).flatMap((out) => out.output);
  const modules = chunks
    .filter((chunk) => chunk.type === 'chunk')
    .flatMap((chunk) => Object.keys(chunk.modules));
  assert.ok(modules.some((id) => id.includes('/quality/dist/browser/')));
  assert.ok(modules.some((id) => id.includes('/quality/dist/contracts/')));
  for (const id of modules) {
    assert.doesNotMatch(
      id,
      /\/quality\/dist\/(?:backend|core|frontend|node-diagnostics)\/|node_modules\/(?:playwright|autocannon|vitest)|__vite-browser-external/,
    );
  }
});
