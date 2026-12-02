import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import { buildEvidenceManifest } from '../scripts/console-evidence-manifest.mjs';
import { parseQualityEvidence } from '../console/src/web/catalog/quality-evidence.ts';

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
