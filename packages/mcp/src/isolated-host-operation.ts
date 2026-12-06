import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export interface IsolatedHostOptions {
  /** Trusted host configuration only; never construct from MCP arguments. */
  module: URL;
  exportName?: string;
  timeoutMs?: number;
  /** Explicit child environment. Parent secrets and execArgv are not inherited. */
  env?: NodeJS.ProcessEnv;
}

/** A fresh OS process for each explicitly host-configured operation. A cancellation
 * kills the child and retains the slot until it closes. This is not a security sandbox;
 * already committed remote effects and descendants require provider-specific fencing. */
export function createIsolatedHostOperation(options: IsolatedHostOptions) {
  const module = options.module;
  const exportName = options.exportName ?? 'default',
    timeoutMs = options.timeoutMs ?? 30000;
  if (
    !(module instanceof URL) ||
    module.protocol !== 'file:' ||
    module.search ||
    module.hash ||
    !/^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(exportName) ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 300000
  )
    throw Error('Invalid isolated host configuration');
  fileURLToPath(module);
  const moduleHref = module.href,
    env = { ...options.env };
  const isolatedGroup = process.platform !== 'win32';
  return (input: unknown, signal?: AbortSignal): Promise<unknown> => {
    if (signal?.aborted) return Promise.reject(Error('Isolated host operation cancelled'));
    const data = JSON.stringify(input ?? null);
    if (!data || Buffer.byteLength(data) > 65536)
      return Promise.reject(Error('Isolated host input exceeds limit'));
    return new Promise((resolve, reject) => {
      const operationId = randomUUID(),
        deadlineMs = Date.now() + timeoutMs;
      const child = fork(new URL('./isolated-host-worker.js', import.meta.url), [], {
        env,
        execArgv: [],
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        serialization: 'json',
        detached: isolatedGroup,
      });
      let failure: Error | undefined,
        output: string | undefined,
        closed = false;
      const stop = (reason: string) => {
        failure ??= Error(reason);
        if (!closed) {
          if (isolatedGroup && child.pid) {
            try {
              process.kill(-child.pid, 'SIGKILL');
              return;
            } catch {
              /* fall back to child */
            }
          }
          child.kill('SIGKILL');
        }
      };
      const cancel = () => stop('Isolated host operation cancelled');
      const timer = setTimeout(() => stop('Isolated host operation timed out'), timeoutMs);
      signal?.addEventListener('abort', cancel, { once: true });
      child.on('error', () => stop('Isolated host process unavailable'));
      child.on('message', (message: unknown) => {
        const m = message as { output?: unknown } | null;
        if (
          output !== undefined ||
          !m ||
          typeof m.output !== 'string' ||
          Buffer.byteLength(m.output) > 1024 * 1024
        ) {
          stop('Invalid isolated host result');
          return;
        }
        output = m.output;
      });
      child.once('close', (code) => {
        closed = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        if (failure || signal?.aborted || code !== 0 || output === undefined) {
          reject(failure ?? Error('Isolated host operation failed'));
          return;
        }
        try {
          resolve(JSON.parse(output));
        } catch {
          reject(Error('Invalid isolated host result'));
        }
      });
      if (signal?.aborted) {
        cancel();
        return;
      }
      child.send(
        { module: moduleHref, exportName, input: data, operationId, deadlineMs },
        (error) => {
          if (error) stop('Isolated host dispatch failed');
        },
      );
    });
  };
}
