import { createServer, type RequestListener } from 'node:http';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

/** Isolated real HTTP fixture, only reachable on loopback, with deterministic cleanup. */
export async function withHttpFixture<T>(
  handler: RequestListener,
  run: (origin: string) => Promise<T>,
): Promise<T> {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Fixture address unavailable');
  try {
    return await run('http://127.0.0.1:' + address.port);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
}

export interface HttpBatchResult {
  requests: number;
  errors: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}
export async function measureHttpBatch(
  origin: string,
  options: { requests: number; concurrency: number; path?: string },
): Promise<HttpBatchResult> {
  const { requests, concurrency, path = '/' } = options;
  if (
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    !Number.isSafeInteger(requests) ||
    requests < 1 ||
    requests > 10000 ||
    !Number.isSafeInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > 100
  )
    throw new TypeError('Invalid loopback load fixture');
  let index = 0,
    errors = 0;
  const times: number[] = [];
  await Promise.all(
    Array.from({ length: Math.min(concurrency, requests) }, async () => {
      while (index < requests) {
        index++;
        const start = performance.now();
        try {
          const response = await fetch(origin + path, {
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
          });
          await response.arrayBuffer();
          if (!response.ok) errors++;
        } catch {
          errors++;
        } finally {
          times.push(performance.now() - start);
        }
      }
    }),
  );
  times.sort((a, b) => a - b);
  const percentile = (n: number) => times[Math.max(0, Math.ceil(times.length * n) - 1)]!;
  return {
    requests,
    errors,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
  };
}
export function assertHttpBudget(
  result: HttpBatchResult,
  budget: { maxP95Ms: number; maxErrorRate: number },
): void {
  if (
    !Number.isFinite(budget.maxP95Ms) ||
    budget.maxP95Ms <= 0 ||
    !Number.isFinite(budget.maxErrorRate) ||
    budget.maxErrorRate < 0 ||
    budget.maxErrorRate > 1
  )
    throw new TypeError('Invalid HTTP regression budget');
  if (result.p95Ms > budget.maxP95Ms || result.errors / result.requests > budget.maxErrorRate)
    throw Error('HTTP regression budget exceeded: ' + JSON.stringify(result));
}

/** Deterministic host adapter fault injection; cooperative cancellation of delay. */
export function faultProvider<T>(
  value: T,
  options: { delayMs?: number; fail?: boolean } = {},
): (signal?: AbortSignal) => Promise<T> {
  const ms = options.delayMs ?? 0;
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > 10000) throw new TypeError('Invalid fault delay');
  return async (signal) => {
    signal?.throwIfAborted();
    if (ms) await delay(ms, undefined, { signal });
    if (options.fail) throw Error('Injected provider failure');
    return value;
  };
}
