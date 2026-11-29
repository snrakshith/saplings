let allowed = false;
let generation = 0;
/** Track the server-confirmed Miner consent in memory; default to no collection. */
export function setTelemetryConsent(value: boolean) {
  generation++;
  allowed = value;
}
export function hasTelemetryConsent() {
  return allowed;
}
export async function refreshTelemetryConsent() {
  const started = generation;
  try {
    const response = await fetch('/api/starter/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) return;
    const session: unknown = await response.json();
    if (started === generation && session && typeof session === 'object' && 'consent' in session)
      allowed = session.consent === true;
  } catch {
    /* Fail closed while the session is unavailable. */
  }
}
