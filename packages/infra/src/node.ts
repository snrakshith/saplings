import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import type { KubernetesRunner } from './providers.js';

export interface KubectlRunnerOptions {
  binary: string;
  kubeconfig: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  /** Open host writer-lock descriptor inherited by kubectl while a command is outstanding. */
  writerLockFd?: number;
  /** Trusted host configuration only; never populate from request headers or body. */
  env?: NodeJS.ProcessEnv;
}

/** Server-only adapter: no shell, bounded output and deadline, redacted errors. */
export function createKubectlRunner(options: KubectlRunnerOptions): KubernetesRunner {
  const { binary, kubeconfig } = options;
  const timeout = options.timeoutMs ?? 330_000;
  const limit = options.maxOutputBytes ?? 4 * 1024 * 1024;
  if (
    !isAbsolute(binary) ||
    !isAbsolute(kubeconfig) ||
    !Number.isSafeInteger(timeout) ||
    timeout < 100 ||
    timeout > 600_000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1024 ||
    limit > 16 * 1024 * 1024
  )
    throw Error('Invalid kubectl runner configuration');
  const env = { ...process.env, ...options.env, KUBECONFIG: kubeconfig };
  return async (args, stdin) => {
    if (
      !Array.isArray(args) ||
      args.length > 40 ||
      args.some((arg) => typeof arg !== 'string' || arg.length > 1024 || arg.includes('\0')) ||
      (stdin !== undefined && Buffer.byteLength(stdin) > limit)
    )
      throw Error('Invalid kubectl request');
    return new Promise((resolve, reject) => {
      const child = spawn(binary, [...args], {
        env,
        shell: false,
        stdio: [
          'pipe',
          'pipe',
          'pipe',
          ...(options.writerLockFd === undefined ? [] : [options.writerLockFd]),
        ],
        windowsHide: true,
      });
      const chunks: Buffer[] = [];
      let total = 0;
      let failure: Error | undefined;
      const stop = (message: string) => {
        if (!failure) failure = Error(message);
        child.kill('SIGKILL');
      };
      const timer = setTimeout(() => stop('kubectl deadline exceeded'), timeout);
      const collect = (chunk: Buffer, stdout: boolean) => {
        total += chunk.length;
        if (total > limit) stop('kubectl output limit exceeded');
        else if (stdout) chunks.push(chunk);
      };
      child.stdout!.on('data', (chunk: Buffer) => collect(chunk, true));
      child.stderr!.on('data', (chunk: Buffer) => collect(chunk, false));
      child.stdin!.on('error', () => stop('kubectl input failed'));
      child.on('error', () => {
        failure = Error('kubectl could not start');
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (failure) reject(failure);
        else if (code !== 0) reject(Error('kubectl failed'));
        else resolve({ stdout: Buffer.concat(chunks).toString('utf8') });
      });
      child.stdin!.end(stdin);
    });
  };
}

export * from './drift-monitor.js';
