import type { DatabaseSync } from 'node:sqlite';
export interface SharedRateLimit {
  check(
    key: string,
    maximum: number,
    windowMs: number,
  ): Promise<{ allowed: boolean; resetAt: number }>;
}
export function sqliteRateLimit(db: DatabaseSync, scope: string, now = Date.now): SharedRateLimit {
  return {
    async check(key, maximum, windowMs) {
      if (
        !Number.isSafeInteger(maximum) ||
        maximum < 1 ||
        !Number.isSafeInteger(windowMs) ||
        windowMs < 1000 ||
        key.length > 128
      )
        throw Error('Invalid rate policy.');
      const window = Math.floor(now() / windowMs),
        resetAt = (window + 1) * windowMs;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM console_rate_windows WHERE scope=? AND window<?').run(
          scope,
          window - 1,
        );
        const row = db
          .prepare(
            'INSERT INTO console_rate_windows(scope,subject,window,hits) VALUES(?,?,?,1) ON CONFLICT(scope,subject,window) DO UPDATE SET hits=min(console_rate_windows.hits+1,?) RETURNING hits',
          )
          .get(scope, key, window, maximum + 1);
        db.exec('COMMIT');
        return { allowed: Number(row?.hits) <= maximum, resetAt };
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}
