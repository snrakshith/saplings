import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import {
  assertReleaseScope,
  publicPackageManifests,
} from '../scripts/release/check-npm-release-scope.mjs';
import {
  verifyPublicVersions,
  verifyVersion,
} from '../scripts/release/verify-public-npm-versions.mjs';

const publicManifest = {
  name: '@saplings/library',
  version: '1.0.0',
  publishConfig: { access: 'public' },
};

function withWorkspace(run) {
  const root = mkdtempSync(join(tmpdir(), 'npm-release-scope-'));
  const add = (path, manifest) => {
    const directory = join(root, path);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest));
    return { path: directory };
  };
  try {
    add('.', { name: 'root', private: true });
    const library = add('packages/library', publicManifest);
    const template = add('templates/starter', { name: '@saplings/starter', private: true });
    const standalone = add('packages/standalone', { name: 'standalone', private: true });
    run({ root, add, library, template, standalone });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('release only accepts public direct-child libraries, not private templates or standalone packages', () => {
  withWorkspace(({ root, library, template, standalone }) => {
    assert.deepEqual(assertReleaseScope([library, template, standalone], root), [publicManifest]);
    assert.deepEqual([...publicPackageManifests(root).keys()], ['@saplings/library']);
  });
});

test('release fails before planning if a template or app becomes public, even with an allowed name', () => {
  withWorkspace(({ root, add, library }) => {
    const template = add('templates/starter', { ...publicManifest, name: '@saplings/starter' });
    const app = add('apps/duplicate', publicManifest);
    for (const workspace of [template, app]) {
      assert.throws(
        () => assertReleaseScope([library, workspace], root),
        /directly under packages/,
      );
    }
  });
});

test('public libraries must be included in the workspace and root must be private', () => {
  withWorkspace(({ root, add, library, template }) => {
    assert.throws(() => assertReleaseScope([template], root), /missing from workspace/);
    add('.', { name: 'root' });
    assert.throws(() => assertReleaseScope([library], root), /root workspace must be private/);
  });
});

test('nonpublic scope or access cannot silently enter the release set', () => {
  withWorkspace(({ root, add }) => {
    add('packages/wrong', { ...publicManifest, name: 'wrong' });
    assert.throws(() => publicPackageManifests(root), /Unexpected public package name/);
    add('packages/wrong', {
      ...publicManifest,
      name: '@saplings/wrong',
      publishConfig: { access: 'restricted' },
    });
    assert.throws(() => publicPackageManifests(root), /@saplings\/wrong/);
  });
});

test('registry lookup is anonymous and requires exact package metadata', async () => {
  const result = { ...publicManifest, dist: { tarball: 'https://registry.npmjs.org/example.tgz' } };
  await verifyVersion(publicManifest, async (url, options) => {
    assert.equal(url, 'https://registry.npmjs.org/%40saplings%2Flibrary/1.0.0');
    assert.equal(options.headers.authorization, undefined);
    return { ok: true, json: async () => result };
  });
  await assert.rejects(
    verifyVersion(publicManifest, async () => ({
      ok: true,
      json: async () => ({ ...result, version: '0.9.0' }),
    })),
    /exact published version/,
  );
  await assert.rejects(
    verifyVersion(publicManifest, async () => ({ ok: false, status: 404 })),
    /HTTP 404/,
  );
});

test('registry propagation retries only pending package versions and fails closed after the limit', async () => {
  const other = { name: '@saplings/other', version: '2.0.0' };
  const calls = [];
  const waits = [];
  await verifyPublicVersions([publicManifest, other], {
    verify: async ({ name }) => {
      calls.push(name);
      if (name === other.name && calls.filter((call) => call === name).length === 1)
        throw new Error('404');
    },
    wait: async (ms) => waits.push(ms),
    attempts: 2,
    interval: 1,
    log: () => {},
  });
  assert.deepEqual(calls, [publicManifest.name, other.name, other.name]);
  assert.deepEqual(waits, [1]);
  await assert.rejects(
    verifyPublicVersions([other], {
      verify: async () => {
        throw new Error('registry HTTP 404');
      },
      wait: async () => {},
      attempts: 2,
      log: () => {},
    }),
    /@saplings\/other@2\.0\.0: registry HTTP 404/,
  );
});

test('release workflow checks scope and tarballs, then verifies packages instead of templates', () => {
  const workflow = readFileSync('.github/workflows/npm-release.yml', 'utf8');
  assert.match(workflow, /check-npm-release-scope\.mjs/);
  assert.ok(
    workflow.indexOf('check-npm-release-scope.mjs') <
      workflow.indexOf('changesets/action/select-mode'),
  );
  assert.match(workflow, /verify-npm-packages\.mjs/);
  assert.match(workflow, /verify-public-npm-versions\.mjs/);
  assert.doesNotMatch(
    workflow,
    /qualify-public-templates|qualify-generated-template|working-directory: sap/,
  );
  const sap = readFileSync('.github/workflows/sap-qualification.yml', 'utf8');
  assert.match(sap, /qualify-generated:\s+if: github.event_name == 'workflow_dispatch'/);
  assert.match(sap, /qualify-generated-local:/);
});
