import { DatabaseSync, backup } from 'node:sqlite';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile, link, rm, readdir, lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const magic = Buffer.from('SAPBACK1');
const max = 256 * 1024 * 1024;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const validName = /^console-\d{13}-[a-f0-9]{16}\.backup$/;
const checkKey = (key) => {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw Error('A 32-byte backup key is required');
};
export function retentionPolicy(count, days) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 365 ||
    !Number.isInteger(days) ||
    days < 1 ||
    days > 3650
  )
    throw Error('Invalid backup retention policy');
  return { count, days };
}
function inspect(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const check = db.prepare('PRAGMA integrity_check').all();
    if (
      check.length !== 1 ||
      check[0].integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').all().length
    )
      throw Error('SQLite integrity check failed');
    const tables = db
      .prepare(
        "SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name",
      )
      .all();
    if (
      !tables.some((t) => t.name === 'console_audit' && t.type === 'table') ||
      !tables.some((t) => t.name === 'console_browser_state' && t.type === 'table')
    )
      throw Error('Not a Console database');
    return hash(JSON.stringify([db.prepare('PRAGMA user_version').get(), tables]));
  } finally {
    db.close();
  }
}
async function boundedRead(path, limit) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > limit) throw Error('Invalid or oversized backup file');
  const data = await readFile(path);
  if (data.length > limit) throw Error('Oversized backup file');
  return data;
}
async function privateDirectory(path) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const stat = await lstat(path);
  if (!stat.isDirectory() || (stat.mode & 0o077) !== 0)
    throw Error('Backup destination must be a private directory');
}
export async function createSnapshot(source, destination, key) {
  checkKey(key);
  await privateDirectory(destination);
  const temp = await mkdtemp(join(tmpdir(), 'saplings-backup-'));
  const snapshot = join(temp, 'snapshot.sqlite');
  const pending = join(destination, '.pending-' + randomBytes(16).toString('hex'));
  try {
    const db = new DatabaseSync(source, { readOnly: true });
    try {
      await backup(db, snapshot);
    } finally {
      db.close();
    }
    const schema = inspect(snapshot);
    const bytes = await boundedRead(snapshot, max);
    const header = Buffer.from(JSON.stringify({ schema, checksum: hash(bytes) }));
    const size = Buffer.alloc(4);
    size.writeUInt32BE(header.length);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(magic);
    const encrypted = Buffer.concat([
      cipher.update(Buffer.concat([size, header, bytes])),
      cipher.final(),
    ]);
    const payload = Buffer.concat([magic, iv, cipher.getAuthTag(), encrypted]);
    const file = join(
      destination,
      'console-' + Date.now() + '-' + randomBytes(8).toString('hex') + '.backup',
    );
    await writeFile(pending, payload, { mode: 0o600, flag: 'wx', flush: true });
    await link(pending, file);
    return { file, checksum: hash(payload), schema };
  } finally {
    await rm(pending, { force: true });
    await rm(temp, { recursive: true, force: true });
  }
}
export async function validateSnapshot(file, key, reference, recoveryPath) {
  checkKey(key);
  const payload = await boundedRead(file, max + 4096);
  if (payload.length < 40 || !payload.subarray(0, 8).equals(magic))
    throw Error('Invalid backup format');
  const decipher = createDecipheriv('aes-256-gcm', key, payload.subarray(8, 20));
  decipher.setAAD(magic);
  decipher.setAuthTag(payload.subarray(20, 36));
  const plain = Buffer.concat([decipher.update(payload.subarray(36)), decipher.final()]);
  const length = plain.readUInt32BE(0);
  if (length < 2 || length > 1024 || length + 4 >= plain.length)
    throw Error('Invalid backup metadata');
  const metadata = JSON.parse(plain.subarray(4, 4 + length).toString('utf8'));
  const bytes = plain.subarray(4 + length);
  if (hash(bytes) !== metadata.checksum) throw Error('Snapshot checksum mismatch');
  const temp = await mkdtemp(join(tmpdir(), 'saplings-restore-'));
  try {
    const path = join(temp, 'candidate.sqlite');
    await writeFile(path, bytes, { mode: 0o600, flag: 'wx' });
    if (inspect(path) !== metadata.schema || inspect(reference) !== metadata.schema)
      throw Error('Incompatible database schema; use a reviewed migration');
    if (recoveryPath !== undefined) {
      const destination = resolve(recoveryPath);
      await privateDirectory(dirname(destination));
      const pending = join(dirname(destination), '.recover-' + randomBytes(16).toString('hex'));
      try {
        await writeFile(pending, bytes, { mode: 0o600, flag: 'wx', flush: true });
        await link(pending, destination); // never overwrite an existing database
      } finally {
        await rm(pending, { force: true });
      }
    }
    return { valid: true, checksum: hash(payload), schema: metadata.schema };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
export async function pruneSnapshots(destination, policy, now = Date.now()) {
  const { count, days } = retentionPolicy(policy.count, policy.days);
  await privateDirectory(destination);
  const names = (await readdir(destination))
    .filter((name) => validName.test(name))
    .sort()
    .reverse();
  const candidates = [];
  for (const name of names) {
    const path = join(destination, name);
    if ((await lstat(path)).isFile()) candidates.push(name);
  }
  let removed = 0;
  for (const [index, name] of candidates.entries()) {
    if (index === 0) continue; // always keep the newest recovery point
    const age = now - Number(name.slice(8, 21));
    if (index >= count || age > days * 86400000) {
      await rm(join(destination, name));
      removed++;
    }
  }
  return removed;
}
if (
  process.argv[1] &&
  (import.meta.url === pathToFileURL(resolve(process.argv[1])).href ||
    new URL('../../ops/backup.mjs', import.meta.url).href ===
      pathToFileURL(resolve(process.argv[1])).href)
) {
  try {
    const [command, ...args] = process.argv.slice(2);
    const raw = process.env.SAPLINGS_CONSOLE_BACKUP_KEY ?? '';
    if (!/^[a-f0-9]{64}$/i.test(raw)) throw Error('Backup key must be 64 hex characters');
    const key = Buffer.from(raw, 'hex');
    if (command === 'snapshot' && args.length === 2) {
      const policy = retentionPolicy(
        Number(process.env.SAPLINGS_CONSOLE_BACKUP_COUNT ?? '14'),
        Number(process.env.SAPLINGS_CONSOLE_BACKUP_DAYS ?? '30'),
      );
      const result = await createSnapshot(args[0], args[1], key);
      await validateSnapshot(result.file, key, args[0]);
      console.log(JSON.stringify({ ...result, removed: await pruneSnapshots(args[1], policy) }));
    } else if (command === 'validate' && args.length === 2)
      console.log(JSON.stringify(await validateSnapshot(args[0], key, args[1])));
    else if (command === 'recover' && args.length === 3)
      console.log(JSON.stringify(await validateSnapshot(args[0], key, args[1], args[2])));
    else
      throw Error(
        'Use snapshot SOURCE DESTINATION, validate SNAPSHOT CURRENT_SCHEMA_DB or recover SNAPSHOT CURRENT_SCHEMA_DB NEW_FILE',
      );
  } catch {
    console.error(
      'Console backup operation failed; inspect configuration and protected local diagnostics.',
    );
    process.exitCode = 1;
  }
}
