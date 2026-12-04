/** Bounded aggregate-only telemetry. No payloads, identifiers, URLs or error messages are accepted. */
export function createLocalTelemetry<T extends string>(events: readonly T[]) {
  if (!events.length || events.length > 100 || new Set(events).size !== events.length)
    throw new Error('Invalid telemetry event catalog');
  const counts = new Map<T, number>(events.map((event) => [event, 0]));
  let consent = false;
  let revision = 0;
  const listeners = new Set<() => void>();
  function publish() {
    revision++;
    for (const listener of listeners) listener();
  }
  return {
    setConsent(value: boolean) {
      if (consent === value) return;
      consent = value;
      if (!value) for (const event of counts.keys()) counts.set(event, 0);
      publish();
    },
    record(event: T) {
      if (!counts.has(event)) throw new Error('Unknown telemetry event');
      if (!consent) return;
      counts.set(event, Math.min(Number.MAX_SAFE_INTEGER, counts.get(event)! + 1));
      publish();
    },
    snapshot: () => Object.fromEntries(counts) as Record<T, number>,
    revision: () => revision,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
