import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { buildEvidenceManifest } from '../scripts/console-evidence-manifest.mjs';
import { parseQualityEvidence } from '../platforms/podium/src/web/catalog/quality-evidence.ts';

test('CI manifest binds checkout and bytes, records missing artifacts without claiming acceptance', () => {
  const dir = mkdtempSync(join(tmpdir(), 'console-evidence-'));
  try {
    mkdirSync(join(dir, 'coverage'));
    writeFileSync(join(dir, 'coverage/coverage-summary.json'), 'fixture');
    const manifest = buildEvidenceManifest(dir, 'a'.repeat(40), '123', '1');
    assert.equal(manifest.artifacts[0].bytes, 7);
    assert.equal(manifest.artifacts[1].status, 'missing');
    const report = parseQualityEvidence(JSON.stringify(manifest));
    assert.equal(report.kind, 'manifest');
    assert.ok(report.rows[2].value.startsWith(manifest.artifacts[0].sha256));
    assert.throws(() => parseQualityEvidence(JSON.stringify({ ...manifest, commit: 'bad' })));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('manifest parser rejects duplicate, foreign, malformed and oversized artifact records', () => {
  const manifest = {
    schema: 'saplings-ci-evidence-v1',
    commit: 'a'.repeat(40),
    runId: '123',
    attempt: '2',
    artifacts: [
      {
        path: 'coverage/coverage-summary.json',
        status: 'present',
        bytes: 7,
        sha256: 'b'.repeat(64),
      },
      { path: 'scan.sarif', status: 'missing' },
      { path: 'quality-results/evidence/checks/report.json', status: 'missing' },
    ],
  };
  const parse = (patch) => parseQualityEvidence(JSON.stringify({ ...manifest, ...patch }));
  assert.equal(parse({}).rows[1].value, '123/2');
  assert.throws(() => parse({ artifacts: manifest.artifacts.slice(0, 2) }));
  assert.throws(() =>
    parse({ artifacts: [manifest.artifacts[0], manifest.artifacts[0], manifest.artifacts[2]] }),
  );
  for (const patch of [{ path: '../private' }, { sha256: 'invalid' }, { bytes: -1 }]) {
    assert.throws(() =>
      parse({
        artifacts: [{ ...manifest.artifacts[0], ...patch }, ...manifest.artifacts.slice(1)],
      }),
    );
  }
  assert.throws(() => parse({ attempt: [] }));
  assert.throws(() => parse({ padding: '€'.repeat(750000) }), /2 MiB/);
});
