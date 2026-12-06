import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';

const runFile = promisify(execFile);
const digestPattern = /^[a-f0-9]{64}$/;
const sha = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
type Settings = { binary: string; cwd: string; planDirectory: string; timeoutMs: number };
export function summarizeTofuJson(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid plan');
  const data = value as {
    resource_changes?: unknown;
    errored?: boolean;
    complete?: boolean;
    applyable?: boolean;
  };
  if (data.errored === true || data.complete === false || data.applyable === false)
    throw Error('Plan incomplete or not applicable');
  const rows = data.resource_changes ?? [];
  if (!Array.isArray(rows) || rows.length > 100000) throw Error('Invalid resource changes');
  const result = { add: 0, change: 0, destroy: 0, replace: 0 };
  for (const row of rows) {
    const actions = row?.change?.actions;
    if (!Array.isArray(actions)) throw Error('Invalid plan action');
    switch (actions.join(',')) {
      case 'create':
        result.add++;
        break;
      case 'update':
        result.change++;
        break;
      case 'delete':
        result.destroy++;
        break;
      case 'create,delete':
      case 'delete,create':
        result.replace++;
        break;
      case 'no-op':
      case 'read':
        break;
      default:
        throw Error('Unsupported plan action');
    }
  }
  return result;
}
/** Trusted local operator configuration only. Never expose raw plan bytes, output or filesystem paths. */
export function localOpenTofu(settings: Settings, execute = runFile) {
  if (
    !settings ||
    ![settings.binary, settings.cwd, settings.planDirectory].every(
      (p) => typeof p === 'string' && isAbsolute(p),
    ) ||
    !Number.isSafeInteger(settings.timeoutMs) ||
    settings.timeoutMs < 1000 ||
    settings.timeoutMs > 120000
  )
    throw Error('Invalid OpenTofu host configuration');
  const config = { ...settings };
  const command = (args: string[]) =>
    execute(config.binary, args, {
      cwd: config.cwd,
      timeout: config.timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'utf8',
      windowsHide: true,
    });
  async function locked<T>(work: () => Promise<T>): Promise<T> {
    await mkdir(config.planDirectory, { recursive: true, mode: 0o700 });
    const metadata = await stat(config.planDirectory);
    if (!metadata.isDirectory() || (metadata.mode & 0o077) !== 0)
      throw Error('Plan directory must be private');
    const lock = join(config.planDirectory, '.execution-lock');
    await mkdir(lock, { mode: 0o700 });
    try {
      return await work();
    } finally {
      await rm(lock, { recursive: true, force: true });
    }
  }
  async function bytes(file: string) {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > 32 * 1024 * 1024) throw Error('Plan size invalid');
    return readFile(file);
  }
  return {
    plan: () =>
      locked(async () => {
        const dir = await mkdtemp(join(config.planDirectory, 'preview-')),
          file = join(dir, 'saved.plan');
        try {
          await command(['plan', '-input=false', '-no-color', '-lock-timeout=5s', '-out=' + file]);
          await chmod(file, 0o600);
          const data = await bytes(file),
            digest = sha(data);
          const shown = await command(['show', '-json', file]);
          const summary = summarizeTofuJson(JSON.parse(String(shown.stdout)));
          if (sha(await bytes(file)) !== digest) throw Error('Plan changed');
          await writeFile(join(config.planDirectory, digest + '.plan'), data, {
            mode: 0o600,
            flag: 'wx',
          }).catch(async (error: unknown) => {
            if (
              (error as NodeJS.ErrnoException).code !== 'EEXIST' ||
              sha(await bytes(join(config.planDirectory, digest + '.plan'))) !== digest
            )
              throw Error('Plan persistence failed');
          });
          return { digest, summary };
        } catch {
          throw Error('OpenTofu plan unavailable');
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      }),
    apply: (digest: string) =>
      locked(async () => {
        if (!digestPattern.test(digest)) throw Error('Invalid saved plan digest');
        const original = join(config.planDirectory, digest + '.plan');
        const dir = await mkdtemp(join(config.planDirectory, 'apply-')),
          file = join(dir, 'saved.plan');
        try {
          await copyFile(original, file, constants.COPYFILE_EXCL);
          await chmod(file, 0o600);
          if (sha(await bytes(file)) !== digest) throw Error('Saved plan digest mismatch');
          // Consume before execution: uncertain outcomes must never automatically retry the same plan.
          await rm(original);
          await command(['apply', '-input=false', '-no-color', '-lock-timeout=5s', file]);
        } catch {
          throw Error('OpenTofu apply denied or outcome uncertain');
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      }),
  };
}
