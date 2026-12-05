import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

type Entries = {
  pending: { state: string; verifier: string; nonce?: string; expires: number };
  session: { token: string; expires: number; oidcVerified?: boolean };
};
type Kind = keyof Entries;
export interface BrowserStateStore {
  get<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  take<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  remove(kind: Kind, id: string): void;
  put<K extends Kind>(kind: K, id: string, entry: Entries[K], now: number): boolean;
}

export function memoryBrowserState(): BrowserStateStore {
  const maps: { [K in Kind]: Map<string, Entries[K]> } = {
    pending: new Map(),
    session: new Map(),
  };
  return {
    get(kind, id, now) {
      const map = maps[kind];
      const entry = map.get(id);
      if (entry && entry.expires > now) return entry;
      map.delete(id);
      return undefined;
    },
    take(kind, id, now) {
      const entry = this.get(kind, id, now);
      maps[kind].delete(id);
      return entry;
    },
    remove(kind, id) {
      maps[kind].delete(id);
    },
    put(kind, id, entry, now) {
      const map = maps[kind];
      for (const [key, row] of map) if (row.expires <= now) map.delete(key);
      if (map.size >= 200) return false;
      map.set(id, entry);
      return true;
    },
  };
}

/** Shared database session storage with one-time callback consumption and encrypted tokens/verifiers. */
export function sqliteBrowserState(
  db: DatabaseSync,
  key: Uint8Array,
  scope: string,
): BrowserStateStore {
  if (key.byteLength !== 32 || !scope)
    throw Error('Browser state requires a 32-byte key and scope');
  const digest = (id: string) => createHash('sha256').update(id).digest('hex');
  const aad = (kind: Kind, id: string, expires: number) =>
    Buffer.from(JSON.stringify([scope, kind, digest(id), expires]));
  const query = (kind: Kind, id: string) =>
    db
      .prepare(
        'SELECT expires, payload FROM console_browser_state WHERE scope=? AND kind=? AND id=?',
      )
      .get(scope, kind, digest(id)) as { expires: number; payload: string } | undefined;
  function decode<K extends Kind>(
    kind: K,
    id: string,
    row: { expires: number; payload: string } | undefined,
    now: number,
  ): Entries[K] | undefined {
    if (!row || row.expires <= now) return undefined;
    try {
      const bytes = Buffer.from(row.payload, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAAD(aad(kind, id, row.expires));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(
        Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
      ) as Entries[K];
    } catch {
      return undefined;
    }
  }
  return {
    get(kind, id, now) {
      return decode(kind, id, query(kind, id), now);
    },
    take(kind, id, now) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = query(kind, id);
        this.remove(kind, id);
        db.exec('COMMIT');
        return decode(kind, id, row, now);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    remove(kind, id) {
      db.prepare('DELETE FROM console_browser_state WHERE scope=? AND kind=? AND id=?').run(
        scope,
        kind,
        digest(id),
      );
    },
    put(kind, id, entry, now) {
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM console_browser_state WHERE scope=? AND expires<=?').run(
          scope,
          now,
        );
        const count = db
          .prepare('SELECT COUNT(*) AS total FROM console_browser_state WHERE scope=? AND kind=?')
          .get(scope, kind) as { total: number };
        if (count.total >= 200) {
          db.exec('COMMIT');
          return false;
        }
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        cipher.setAAD(aad(kind, id, entry.expires));
        const encrypted = Buffer.concat([
          cipher.update(JSON.stringify(entry), 'utf8'),
          cipher.final(),
        ]);
        const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
        db.prepare(
          'INSERT INTO console_browser_state (scope,kind,id,expires,payload) VALUES (?,?,?,?,?)',
        ).run(scope, kind, digest(id), entry.expires, payload);
        db.exec('COMMIT');
        return true;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
