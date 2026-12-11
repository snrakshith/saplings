import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import {
  createSnapshot,
  validateSnapshot,
  retentionPolicy,
  pruneSnapshots,
} from '../platforms/podium/tools/backup/backup.mjs';

test('encrypted SQLite snapshot validates integrity and refuses wrong key, tampering and incompatible schema', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'batch20-'));
  const source = join(dir, 'source.sqlite');
  const db = new DatabaseSync(source);
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE console_audit(id INTEGER PRIMARY KEY, value TEXT); CREATE TABLE console_browser_state(id TEXT PRIMARY KEY); INSERT INTO console_audit VALUES(1,'sensitive-fixture');",
    );
    const key = randomBytes(32);
    const out = join(dir, 'backups');
    const result = await createSnapshot(source, out, key);
    assert.match(result.checksum, /^[a-f0-9]{64}$/);
    assert.equal((await validateSnapshot(result.file, key, source)).valid, true);
    assert.ok(!(await readFile(result.file)).includes(Buffer.from('sensitive-fixture')));
    const recovered = join(dir, 'recovered.sqlite');
    assert.equal((await validateSnapshot(result.file, key, source, recovered)).valid, true);
    const restored = new DatabaseSync(recovered, { readOnly: true });
    try {
      assert.equal(
        restored.prepare('SELECT value FROM console_audit WHERE id=1').get().value,
        'sensitive-fixture',
      );
    } finally {
      restored.close();
    }
    await assert.rejects(validateSnapshot(result.file, key, source, recovered));
    await assert.rejects(validateSnapshot(result.file, randomBytes(32), source));
    const corrupted = await readFile(result.file);
    corrupted[corrupted.length - 1] ^= 1;
    const bad = join(out, 'corrupt.backup');
    await writeFile(bad, corrupted);
    await assert.rejects(validateSnapshot(bad, key, source));
    db.exec('CREATE TABLE newer(id INTEGER)');
    await assert.rejects(validateSnapshot(result.file, key, source), /Incompatible/);
    assert.throws(() => retentionPolicy(0, 30));
    const older = join(out, 'console-1000000000000-1234567890abcdef.backup');
    await writeFile(older, 'old');
    assert.equal(await pruneSnapshots(out, retentionPolicy(1, 1)), 1);
    assert.equal((await readFile(bad)).length, corrupted.length);
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
