/** Platform-neutral, validated reader. One instance per authenticated scope. */
export function createScopedConfigReader<T>(options: {
  fallback: T;
  load: () => Promise<unknown>;
  parse: (value: unknown) => T;
  ttlMs?: number;
  now?: () => number;
}) {
  const now = options.now ?? Date.now;
  const ttlMs = options.ttlMs ?? 30000;
  if (!Number.isFinite(ttlMs) || ttlMs < 0) throw new Error('Invalid config TTL');
  let cached = options.fallback;
  let until = 0;
  let generation = 0;
  let pending: Promise<T> | undefined;
  return {
    reset() {
      generation++;
      cached = options.fallback;
      until = 0;
      pending = undefined;
    },
    read(force = false): Promise<T> {
      if (!force && now() < until) return Promise.resolve(cached);
      if (pending) return pending;
      const epoch = generation;
      const task = Promise.resolve()
        .then(options.load)
        .then(options.parse)
        .then((value) => {
          if (epoch === generation) {
            cached = value;
            until = now() + ttlMs;
          }
          return epoch === generation ? cached : options.fallback;
        })
        .catch(() => {
          if (epoch === generation) {
            cached = options.fallback;
            until = now() + ttlMs;
          }
          return options.fallback;
        });
      pending = task;
      void task.then(() => {
        if (pending === task) pending = undefined;
      });
      return task;
    },
  };
}
