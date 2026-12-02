type Check = () => Promise<void>;
type Result = { name: string; status: 'ok' | 'degraded' | 'not-configured' };

/** Only host-owned checks; no caller-provided URL, credentials or raw error output. */
export function providerDiagnostics(checks: Readonly<Record<string, Check>> = {}) {
  let cached: { at: number; items: Result[] } | undefined;
  let pending: Promise<Result[]> | undefined;
  const names = ['storage', 'mail', 'ses', 'sns', 'valkey', 'database'] as const;
  async function run(name: (typeof names)[number]): Promise<Result> {
    if (!Object.hasOwn(checks, name)) return { name, status: 'not-configured' };
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.resolve().then(() => checks[name]()),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Diagnostic deadline')), 3000);
        }),
      ]);
      return { name, status: 'ok' };
    } catch {
      return { name, status: 'degraded' };
    } finally {
      clearTimeout(timer);
    }
  }
  return async () => {
    if (cached && Date.now() - cached.at < 30000) return cached;
    if (!pending) {
      pending = Promise.all(names.map(run)).then((items) => {
        cached = { at: Date.now(), items };
        return items;
      });
      void pending.finally(() => {
        pending = undefined;
      });
    }
    await pending;
    return cached!;
  };
}
