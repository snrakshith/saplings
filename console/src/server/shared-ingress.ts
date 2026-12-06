import type { DatabaseSync } from 'node:sqlite';

/** One bounded, deployment-wide fixed window for the loopback ingress. */
export function sharedIngress(db: DatabaseSync, now = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS console_ingress_budget (
    id INTEGER PRIMARY KEY CHECK (id = 1), window_start INTEGER NOT NULL,
    used INTEGER NOT NULL CHECK (used >= 0)
  ) STRICT`);
  const consume = db.prepare(`INSERT INTO console_ingress_budget VALUES (1, ?, 1)
    ON CONFLICT(id) DO UPDATE SET
      window_start = max(window_start, excluded.window_start),
      used = CASE WHEN excluded.window_start > window_start THEN 1 ELSE used + 1 END
    WHERE excluded.window_start > window_start OR used < ?
    RETURNING window_start`);
  return (maximum = 600) => {
    if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > 600)
      throw Error('Invalid shared ingress limit');
    const time = now();
    const window = Math.floor(time / 60000) * 60000;
    const result = consume.get(window, maximum);
    return {
      allowed: Boolean(result),
      retryAfter: Math.max(1, Math.ceil((window + 60000 - time) / 1000)),
    };
  };
}
