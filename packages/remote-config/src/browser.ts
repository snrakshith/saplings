import type { Document } from './types.js';

/** One reader per authenticated scope. Call reset on logout or scope change. */
export function createConfigReader<T extends Document>(
  url: string,
  fallback: T,
  settings: {
    refreshMs?: number;
    fetch?: typeof fetch;
    failClosed?: boolean;
    parse?: (value: unknown) => T;
  } = {},
) {
  const request = settings.fetch ?? fetch;
  if (
    settings.refreshMs !== undefined &&
    (!Number.isFinite(settings.refreshMs) || settings.refreshMs < 0)
  )
    throw new Error('Invalid config refresh interval.');
  let cached: { value: T; etag: string | null } | undefined;
  let nextRead = 0;
  let generation = 0;
  let inFlight: Promise<T> | undefined;
  return {
    reset() {
      generation++;
      inFlight = undefined;
      cached = undefined;
      nextRead = 0;
    },
    async read(time = Date.now(), { force = false } = {}): Promise<T> {
      if (!force && time < nextRead) return cached?.value ?? fallback;
      if (inFlight) return inFlight;
      const task = (async () => {
        const started = ++generation;
        try {
          const response = await request(url, {
            credentials: 'same-origin',
            cache: 'no-store',
            headers: cached?.etag ? { 'If-None-Match': cached.etag } : {},
          });
          if (started !== generation) return fallback;
          if ([401, 403, 404].includes(response.status)) cached = undefined;
          else if (response.ok) {
            const payload = (await response.json()) as { value: T };
            if (started !== generation) return fallback;
            cached = {
              value: settings.parse ? settings.parse(payload.value) : payload.value,
              etag: response.headers.get('etag'),
            };
          } else if (settings.failClosed && response.status !== 304) {
            cached = undefined;
          }
          nextRead = time + (settings.refreshMs ?? 30_000);
        } catch {
          if (started === generation) {
            if (settings.failClosed) cached = undefined;
            nextRead = time + (settings.refreshMs ?? 30_000);
          }
        }
        return started === generation ? (cached?.value ?? fallback) : fallback;
      })();
      inFlight = task;
      try {
        return await task;
      } finally {
        if (inFlight === task) inFlight = undefined;
      }
    },
  };
}

export { createScopedConfigReader } from './reader.js';
export * from './rollout.js';
