import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recoverArtifactUpload } from '../../../scripts/recover-console-artifact-upload.mjs';

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), 'batch29-upload-test-'));
  try {
    await mkdir(join(root, 'coverage'));
    await writeFile(join(root, 'coverage/coverage-summary.json'), 'fixture');
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const input = {
  commit: 'a'.repeat(40),
  runId: '123',
  attempt: '2',
  gateExitCode: 7,
  delay: async () => {},
};
test('transient upload failure retries exact attempt and preserves failed gate', () =>
  fixture(async (root) => {
    let count = 0;
    const client = {
      listArtifacts: async () => ({ artifacts: [] }),
      async uploadArtifact(name, files, stage) {
        assert.equal(name, 'console-evidence-recovery-123-2-aaaaaaaaaaaa');
        assert.ok(files.every((file) => file.startsWith(stage)));
        const manifest = JSON.parse(await readFile(join(stage, 'recovery-manifest.json'), 'utf8'));
        assert.equal(manifest.gateExitCode, 7);
        assert.equal(manifest.artifacts[0].status, 'present');
        if (++count === 1) throw Object.assign(Error('temporary'), { statusCode: 503 });
        return { id: 42 };
      },
    };
    const result = await recoverArtifactUpload({ ...input, root, client });
    assert.equal(result.uploadStatus, 'uploaded');
    assert.equal(result.attempts, 2);
    assert.equal(result.exitCode, 7);
    assert.equal(result.artifactId, 42);
  }));
test('ambiguous success is not retried or treated as certification', () =>
  fixture(async (root) => {
    let count = 0,
      created = false;
    const client = {
      listArtifacts: async () => ({
        artifacts: created ? [{ name: 'console-evidence-recovery-123-2-aaaaaaaaaaaa' }] : [],
      }),
      async uploadArtifact() {
        count++;
        created = true;
        throw Object.assign(Error('timeout'), { code: 'ETIMEDOUT' });
      },
    };
    const result = await recoverArtifactUpload({ ...input, root, client });
    assert.equal(result.uploadStatus, 'unknown');
    assert.equal(count, 1);
    assert.equal(result.exitCode, 7);
  }));
test('outage cannot turn originally passing gate into successful evidence', () =>
  fixture(async (root) => {
    const client = {
      listArtifacts: async () => {
        throw Error('unavailable');
      },
      async uploadArtifact() {
        assert.fail('No upload without reconciliation');
      },
    };
    const result = await recoverArtifactUpload({ ...input, gateExitCode: 0, root, client });
    assert.equal(result.uploadStatus, 'unknown');
    assert.equal(result.exitCode, 1);
  }));
test('upload with missing artifacts cannot certify a passing gate', () =>
  fixture(async (root) => {
    const client = {
      listArtifacts: async () => ({ artifacts: [] }),
      uploadArtifact: async () => ({ id: 43 }),
    };
    const result = await recoverArtifactUpload({ ...input, gateExitCode: 0, root, client });
    assert.equal(result.uploadStatus, 'uploaded');
    assert.equal(result.missingArtifacts.length, 2);
    assert.equal(result.exitCode, 1);
  }));
test('complete recovered artifact set preserves a passing gate', () =>
  fixture(async (root) => {
    await writeFile(join(root, 'scan.sarif'), 'fixture');
    await mkdir(join(root, 'quality-results/evidence/checks'), { recursive: true });
    await writeFile(join(root, 'quality-results/evidence/checks/report.json'), 'fixture');
    const client = {
      listArtifacts: async () => ({ artifacts: [] }),
      uploadArtifact: async () => ({ id: 44 }),
    };
    const result = await recoverArtifactUpload({ ...input, gateExitCode: 0, root, client });
    assert.equal(result.uploadStatus, 'uploaded');
    assert.deepEqual(result.missingArtifacts, []);
    assert.equal(result.exitCode, 0);
  }));
