import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, fstatSync, openSync, realpathSync } from 'node:fs';

/** The OS holds this local writer lock until the console AND its last kubectl child exit. */
export function acquireWriterLock(database: string) {
  const fd = openSync(realpathSync(database) + '.writer.lock', 'a+', 0o600);
  try {
    const result = spawnSync('/usr/bin/flock', ['--exclusive', '--nonblock', '3'], {
      stdio: ['ignore', 'ignore', 'ignore', fd],
    });
    if (result.status !== 0) throw Error('Cannot acquire the local infrastructure writer lock.');
    const { dev, ino } = fstatSync(fd, { bigint: true });
    const prefix = 'flock:' + dev + ':' + ino + ':';
    const id = prefix + randomUUID();
    return {
      fd,
      id,
      async fence(_target: unknown, _operation: string, worker?: string) {
        return Boolean(worker?.startsWith(prefix) && worker !== id);
      },
      close: () => closeSync(fd),
    };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}
