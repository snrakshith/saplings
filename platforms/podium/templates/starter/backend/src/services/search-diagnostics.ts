/** Metadata-only probe. Empty search results are healthy; never disclose documents or raw errors. */
export async function searchDiagnostics(
  check?: () => Promise<unknown>,
  now = Date.now,
  deadlineMs = 2500,
) {
  const started = now();
  let status = 'not-configured';
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (check) {
    try {
      await Promise.race([
        Promise.resolve().then(check),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error('deadline')), deadlineMs);
        }),
      ]);
      status = 'ok';
    } catch {
      status = 'degraded';
    } finally {
      clearTimeout(timer);
    }
  }
  const finished = now();
  return {
    status,
    configured: Boolean(check),
    checkedAt: new Date(finished).toISOString(),
    durationMs: Math.max(0, finished - started),
  };
}
export function searchObservationFresh(
  observation: { checkedAt: string },
  now = Date.now(),
  maxAgeMs = 30000,
) {
  const age = now - Date.parse(observation.checkedAt);
  return Number.isFinite(age) && age >= 0 && age < maxAgeMs;
}
