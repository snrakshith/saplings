import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import {
  saasFeatures,
  securityScanners,
  expansionCandidates,
  expansionProfiles,
  planExpansionProfile,
  packageExpansions,
  crossCuttingExpansions,
} from '../packages/catalog/src/index.ts';
import { buildConsoleCatalog, packageEvidence } from '../scripts/console-catalog.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const snapshot = buildConsoleCatalog(
  root,
  saasFeatures,
  securityScanners,
  expansionCandidates,
  expansionProfiles.map(({ id }) => planExpansionProfile(id)),
  packageExpansions,
  crossCuttingExpansions,
);
const entries = (id) => snapshot.groups.find((group) => group.id === id).entries;
const json = (path) => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));

test('console inventory reflects canonical catalogs and current manifests', () => {
  const manifests = readdirSync(new URL('../packages/', import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap(({ name }) => {
      try {
        return [json('packages/' + name + '/package.json').name];
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
    });
  assert.deepEqual(
    entries('packages')
      .map((entry) => entry.id)
      .sort(),
    manifests.sort(),
  );
  assert.deepEqual(
    entries('features').map((entry) => entry.id),
    saasFeatures.map((entry) => entry.id),
  );
  assert.deepEqual(
    entries('scanners').map((entry) => entry.id),
    securityScanners.map((entry) => entry.id),
  );
  assert.deepEqual(
    entries('adapters').map((entry) => entry.id),
    json('packages/adapters/expansion-catalog.json').map((entry) => entry.id),
  );
  assert.deepEqual(
    entries('scaffolds').map((entry) => entry.id),
    json('platforms/podium/templates/starter/scaffolds/manifest.json').profiles.map(
      (entry) => entry.id,
    ),
  );
});

test('historical evidence never implies current acceptance and missing records are explicit', () => {
  assert.equal(packageEvidence({ version: '2' }, undefined), 'No historical record');
  assert.equal(packageEvidence({ version: '2' }, { version: '1' }), 'Historical version mismatch');
  assert.equal(
    packageEvidence({ version: '2' }, { version: '2', acceptanceStatus: 'passed' }),
    'Historical version match; current acceptance unverified',
  );
  const register = json('docs/readiness/core-register.json');
  assert.equal(snapshot.historicalResult, register.result);
  assert.equal(snapshot.baselineCommit, register.baselineCommit);
  assert.equal(entries('readiness').length, register.gates.length + register.backlog.length);
  const names = new Set(entries('packages').map((entry) => entry.id));
  assert.deepEqual(
    snapshot.orphanedPackages,
    register.packages.filter((record) => !names.has(record.name)).map((record) => record.name),
  );
});

test('adapter setup metadata preserves live verification and validates declared exports', () => {
  const source = json('packages/adapters/expansion-catalog.json');
  for (const adapter of source) {
    const entry = entries('adapters').find((item) => item.id === adapter.id);
    assert.ok(
      entry.status.endsWith(
        adapter.liveVerified === true ? 'live verified (catalog)' : 'live unverified',
      ),
    );
    if (adapter.status === 'implemented') {
      assert.equal(
        entry.details.find((item) => item.label === 'Declared export exists').value,
        'Yes',
      );
    }
    assert.equal(
      entry.details.find((item) => item.label === 'Required binding names (not values)').value,
      adapter.setup?.requiredBindings?.join(', ') || 'None recorded',
    );
  }
});

test('integration references use checked-in package README files and version metadata', () => {
  assert.ok(snapshot.packageDocs.length > 0);
  for (const doc of snapshot.packageDocs) {
    const source = readFileSync(new URL('../' + doc.path, import.meta.url), 'utf8');
    assert.equal(doc.content, source.slice(0, 24000));
    assert.equal(doc.truncated, source.length > 24000);
    assert.equal(doc.version, json(doc.path.replace(/README\.md$/, 'package.json')).version);
  }
});

test('expansion and application plans are separate from executable scaffold inventory', () => {
  assert.equal(entries('saas-expansion').length, 50);
  assert.equal(entries('saas-expansion-profiles').length, 10);
  assert.equal(entries('saas-package-expansions').length, 22);
  assert.equal(entries('saas-cross-cutting').length, 25);
  assert.ok(entries('saas-expansion').every(({ status }) => status.startsWith('Proposed')));
  assert.ok(entries('saas-expansion-profiles').every(({ status }) => status.includes('Preview')));
});
