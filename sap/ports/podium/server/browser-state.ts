import { browserKeyring, type Keyring } from './browser-keyring.js';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export type BrowserEntries = {
  pending: { state: string; verifier: string; nonce?: string; expires: number };
  session: {
    token: string;
    expires: number;
    oidcVerified?: boolean;
    subject?: string;
    principalEpoch?: number;
    absoluteExpires?: number;
    accessExpires?: number;
    mfaAt?: number;
    refreshToken?: string;
    /** Non-credential handle preserved through cookie rotation and token renewal. */
    handle?: string;
    createdAt?: number;
  };
};
type Entries = BrowserEntries;
type Kind = keyof Entries;
export type SessionInventoryItem = {
  handle: string;
  current: boolean;
  createdAt: number | null;
  expires: number;
  absoluteExpires: number | null;
};

export function sessionInventoryItem(
  entry: BrowserEntries['session'],
  current: BrowserEntries['session'],
  now: number,
): SessionInventoryItem | undefined {
  if (
    !entry.handle ||
    !/^[A-Za-z0-9_-]{43}$/.test(entry.handle) ||
    !entry.oidcVerified ||
    !current.subject ||
    entry.subject !== current.subject ||
    entry.principalEpoch !== current.principalEpoch ||
    entry.expires <= now ||
    (entry.absoluteExpires ?? 0) <= now
  )
    return undefined;
  return {
    handle: entry.handle,
    current: current.handle === entry.handle,
    createdAt: entry.createdAt ?? null,
    expires: entry.expires,
    absoluteExpires: entry.absoluteExpires ?? null,
  };
}
export const sessionHandleKey = (handle: string) => 'inventory:' + handle;

export interface BrowserStateStore {
  readonly durable?: boolean;
  get<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  take<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  remove(kind: Kind, id: string): void;
  principalEpoch(subject: string): number;
  revokePrincipal(subject: string): void;
  revokeSession(id: string, now: number): void;
  listOwnSessions(currentId: string, now: number): SessionInventoryItem[];
  revokeOwnSession(currentId: string, handle: string, now: number): boolean;
  renew(id: string, now: number, expires: number): boolean;
  put<K extends Kind>(kind: K, id: string, entry: Entries[K], now: number): boolean;
  rotateSession(id: string, nextId: string, now: number): boolean;
  cleanup?(now: number, limit: number): number;
  rotate?(limit: number): number;
  ready?(): boolean;
}

export function memoryBrowserState(): BrowserStateStore {
  const maps: { [K in Kind]: Map<string, Entries[K]> } = {
    pending: new Map(),
    session: new Map(),
  };
  const epochs = new Map<string, number>();
  const revoked = new Map<string, number>();
  return {
    revokeSession(id, now) {
      maps.session.delete(id);
      for (const [k, at] of revoked) if (at <= now) revoked.delete(k);
      if (id) revoked.set(id, now + 3600000);
    },
    listOwnSessions(currentId, now) {
      const current = this.get('session', currentId, now);
      if (!current?.subject || current.principalEpoch !== this.principalEpoch(current.subject))
        return [];
      return [...maps.session.values()]
        .flatMap((entry) => {
          const item = sessionInventoryItem(entry, current, now);
          return item ? [item] : [];
        })
        .sort((a, b) => Number(b.current) - Number(a.current) || b.expires - a.expires);
    },
    revokeOwnSession(currentId, handle, now) {
      const current = this.get('session', currentId, now);
      if (!current?.subject || current.principalEpoch !== this.principalEpoch(current.subject))
        return false;
      for (const [id, entry] of maps.session) {
        const item = sessionInventoryItem(entry, current, now);
        if (item?.handle !== handle || item.current || id === currentId) continue;
        revoked.set(sessionHandleKey(handle), now + 3600000);
        this.revokeSession(id, now);
        return true;
      }
      return false;
    },
    principalEpoch(subject) {
      return epochs.get(subject) ?? 0;
    },
    revokePrincipal(subject) {
      if (!epochs.has(subject) && epochs.size >= 1000)
        throw Error('Principal revocation registry full');
      epochs.set(subject, (epochs.get(subject) ?? 0) + 1);
    },
    renew(id, now, expires) {
      const row = this.get('session', id, now);
      if (
        !row ||
        !row.subject ||
        row.principalEpoch !== this.principalEpoch(row.subject) ||
        !row.absoluteExpires ||
        !row.accessExpires
      )
        return false;
      const next = Math.min(
        expires,
        row.absoluteExpires,
        row.refreshToken ? Infinity : row.accessExpires,
      );
      if (next <= now) return false;
      maps.session.set(id, { ...row, expires: next });
      return true;
    },
    rotateSession(id, nextId, now) {
      if (!id || !nextId || id === nextId) return false;
      const row = this.get('session', id, now);
      if (
        !row ||
        maps.session.has(nextId) ||
        (revoked.get(nextId) ?? 0) > now ||
        (row.subject && row.principalEpoch !== this.principalEpoch(row.subject))
      )
        return false;
      this.revokeSession(id, now);
      maps.session.set(nextId, row);
      return true;
    },
    cleanup(now, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 400)
        throw Error('Invalid cleanup limit');
      let removed = 0;
      for (const map of Object.values(maps)) {
        for (const [id, row] of map) {
          if (removed === limit) return removed;
          if (row.expires <= now) {
            map.delete(id);
            removed++;
          }
        }
      }
      return removed;
    },
    ready: () => true,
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
      if (
        map.size >= 200 ||
        map.has(id) ||
        entry.expires <= now ||
        (kind === 'session' && (revoked.get(id) ?? 0) > now)
      )
        return false;
      if (kind === 'session') {
        const session = entry as Entries['session'];
        if (
          (session.subject && session.principalEpoch !== this.principalEpoch(session.subject)) ||
          (session.handle && (revoked.get(sessionHandleKey(session.handle)) ?? 0) > now)
        )
          return false;
      }
      map.set(id, entry);
      return true;
    },
  };
}

/** Shared database session storage with one-time callback consumption and encrypted tokens/verifiers. */
export function sqliteBrowserState(
  db: DatabaseSync,
  key: Uint8Array | Keyring,
  scope: string,
  previousKeys: readonly Uint8Array[] = [],
): BrowserStateStore {
  const ring = browserKeyring(key);
  const versioned = !(key instanceof Uint8Array);
  if (
    !scope ||
    previousKeys.length > 3 ||
    previousKeys.some((k) => k.byteLength !== 32) ||
    (versioned && previousKeys.length)
  )
    throw Error('Browser state requires a 32-byte key and scope');
  db.exec(
    'CREATE TABLE IF NOT EXISTS console_principal_epochs(scope TEXT NOT NULL, subject_digest TEXT NOT NULL, epoch INTEGER NOT NULL, PRIMARY KEY(scope,subject_digest)) STRICT',
  );
  db.exec(
    'CREATE TABLE IF NOT EXISTS console_revoked_sessions(scope TEXT NOT NULL,id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(scope,id)) STRICT',
  );
  const digest = (id: string) => createHash('sha256').update(id).digest('hex');
  const activeKey = Buffer.from(ring.keys[ring.active]!);
  const oldKeys = versioned
    ? Object.entries(ring.keys)
        .filter(([id]) => id !== ring.active)
        .map(([, k]) => Buffer.from(k))
    : previousKeys.map((k) => Buffer.from(k));
  const aad = (kind: Kind, hashedId: string, expires: number) =>
    Buffer.from(JSON.stringify([scope, kind, hashedId, expires]));
  db.exec(`CREATE TABLE IF NOT EXISTS console_browser_key_audit (
    id INTEGER PRIMARY KEY, scope TEXT NOT NULL, rotated INTEGER NOT NULL, at INTEGER NOT NULL
  ) STRICT`);
  type Row = { kind: Kind; id: string; expires: number; payload: string };
  const rows = () =>
    db
      .prepare(
        'SELECT kind,id,expires,payload FROM console_browser_state WHERE scope=? ORDER BY kind,id',
      )
      .all(scope) as unknown as Row[];
  function decrypt(row: Row, candidate: Uint8Array) {
    const parts = row.payload.split('.');
    const version = parts.length === 3 && parts[0] === 'v1' ? parts[1] : undefined;
    if (parts.length !== 1 && !version) throw Error('Invalid ciphertext');
    if (
      version &&
      (!Object.hasOwn(ring.keys, version) ||
        !Buffer.from(candidate).equals(Buffer.from(ring.keys[version]!)))
    )
      throw Error('Key mismatch');
    if (
      !version &&
      versioned &&
      (!ring.legacy || !Buffer.from(candidate).equals(Buffer.from(ring.keys[ring.legacy]!)))
    )
      throw Error('Legacy key mismatch');
    const bytes = Buffer.from(version ? parts[2]! : row.payload, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', candidate, bytes.subarray(0, 12));
    decipher.setAAD(
      version
        ? Buffer.from(JSON.stringify([scope, row.kind, row.id, row.expires, version]))
        : aad(row.kind, row.id, row.expires),
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
  }
  function encrypt(row: Pick<Row, 'kind' | 'id' | 'expires'>, plain: Uint8Array) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', activeKey, iv);
    cipher.setAAD(
      versioned
        ? Buffer.from(JSON.stringify([scope, row.kind, row.id, row.expires, ring.active]))
        : aad(row.kind, row.id, row.expires),
    );
    return Buffer.concat([iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  }
  function seal(row: Pick<Row, 'kind' | 'id' | 'expires'>, plain: Uint8Array) {
    const bytes = encrypt(row, plain);
    return (
      (versioned ? 'v1.' + ring.active + '.' : '') +
      Buffer.concat([bytes.subarray(0, 12), bytes.subarray(-16), bytes.subarray(12, -16)]).toString(
        'base64url',
      )
    );
  }
  function open(row: Row, keys: readonly Uint8Array[]) {
    for (const candidate of keys) {
      try {
        return decrypt(row, candidate);
      } catch {
        /* try configured predecessor */
      }
    }
    return undefined;
  }
  const limitCheck = (limit: number) => {
    if (!Number.isInteger(limit) || limit < 1 || limit > 400)
      throw Error('Invalid maintenance limit');
  };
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
      const plain = open({ kind, id: digest(id), ...row }, [activeKey, ...oldKeys]);
      return plain ? (JSON.parse(plain.toString('utf8')) as Entries[K]) : undefined;
    } catch {
      return undefined;
    }
  }
  const inventoryRows = (now: number) =>
    db
      .prepare(
        "SELECT kind,id,expires,payload FROM console_browser_state WHERE scope=? AND kind='session' AND expires>? ORDER BY id LIMIT 201",
      )
      .all(scope, now) as unknown as Row[];
  function inventoryEntry(row: Row): Entries['session'] | undefined {
    const plain = open(row, [activeKey, ...oldKeys]);
    if (!plain) throw Error('Browser state key mismatch');
    return JSON.parse(plain.toString('utf8')) as Entries['session'];
  }
  return {
    durable: true,
    listOwnSessions(currentId, now) {
      const current = this.get('session', currentId, now);
      if (!current?.subject || current.principalEpoch !== this.principalEpoch(current.subject))
        return [];
      const rows = inventoryRows(now);
      if (rows.length > 200) throw Error('Browser state capacity exceeded');
      return rows
        .flatMap((row) => {
          const entry = inventoryEntry(row);
          const item = entry && sessionInventoryItem(entry, current, now);
          return item ? [item] : [];
        })
        .sort((a, b) => Number(b.current) - Number(a.current) || b.expires - a.expires);
    },
    revokeOwnSession(currentId, handle, now) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const current = this.get('session', currentId, now);
        let success = false;
        if (current?.subject && current.principalEpoch === this.principalEpoch(current.subject)) {
          const rows = inventoryRows(now);
          if (rows.length > 200) throw Error('Browser state capacity exceeded');
          for (const row of rows) {
            const entry = inventoryEntry(row);
            const item = entry && sessionInventoryItem(entry, current, now);
            if (item?.handle !== handle || item.current || row.id === digest(currentId)) continue;
            for (const hashedId of [row.id, digest(sessionHandleKey(handle))])
              db.prepare(
                'INSERT INTO console_revoked_sessions VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET expires=excluded.expires',
              ).run(scope, hashedId, now + 3600000);
            db.prepare(
              "DELETE FROM console_browser_state WHERE scope=? AND kind='session' AND id=?",
            ).run(scope, row.id);
            success = true;
            break;
          }
        }
        db.exec('COMMIT');
        return success;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    revokeSession(id, now) {
      if (!id) return;
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('DELETE FROM console_revoked_sessions WHERE expires<=?').run(now);
        db.prepare(
          'INSERT INTO console_revoked_sessions VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET expires=excluded.expires',
        ).run(scope, digest(id), now + 3600000);
        this.remove('session', id);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    principalEpoch(subject) {
      return Number(
        db
          .prepare('SELECT epoch FROM console_principal_epochs WHERE scope=? AND subject_digest=?')
          .get(scope, digest(subject))?.epoch ?? 0,
      );
    },
    revokePrincipal(subject) {
      db.prepare(
        'INSERT INTO console_principal_epochs VALUES(?,?,1) ON CONFLICT(scope,subject_digest) DO UPDATE SET epoch=epoch+1',
      ).run(scope, digest(subject));
    },
    renew(id, now, expires) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = this.get('session', id, now);
        if (
          !row ||
          !row.subject ||
          row.principalEpoch !== this.principalEpoch(row.subject) ||
          !row.absoluteExpires ||
          !row.accessExpires
        ) {
          db.exec('COMMIT');
          return false;
        }
        const next = Math.min(
          expires,
          row.absoluteExpires,
          row.refreshToken ? Infinity : row.accessExpires,
        );
        if (next <= now) {
          db.exec('COMMIT');
          return false;
        }
        const entry = { ...row, expires: next };
        db.prepare(
          "UPDATE console_browser_state SET expires=?,payload=? WHERE scope=? AND kind='session' AND id=?",
        ).run(
          next,
          seal(
            { kind: 'session', id: digest(id), expires: entry.expires },
            Buffer.from(JSON.stringify(entry)),
          ),
          scope,
          digest(id),
        );
        db.exec('COMMIT');
        return true;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    rotateSession(id, nextId, now) {
      if (!id || !nextId || id === nextId) return false;
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = this.get('session', id, now);
        if (
          !row ||
          query('session', nextId) ||
          db
            .prepare('SELECT 1 FROM console_revoked_sessions WHERE scope=? AND id=? AND expires>?')
            .get(scope, digest(nextId), now) ||
          (row.subject && row.principalEpoch !== this.principalEpoch(row.subject))
        ) {
          db.exec('COMMIT');
          return false;
        }
        this.remove('session', id);
        db.prepare(
          'INSERT INTO console_revoked_sessions VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET expires=excluded.expires',
        ).run(scope, digest(id), now + 3600000);
        db.prepare(
          'INSERT INTO console_browser_state(scope,kind,id,expires,payload) VALUES(?,?,?,?,?)',
        ).run(
          scope,
          'session',
          digest(nextId),
          row.expires,
          seal(
            { kind: 'session', id: digest(nextId), expires: row.expires },
            Buffer.from(JSON.stringify(row)),
          ),
        );
        db.exec('COMMIT');
        return true;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    cleanup(now, limit) {
      limitCheck(limit);
      return Number(
        db
          .prepare(
            'DELETE FROM console_browser_state WHERE rowid IN (SELECT rowid FROM console_browser_state WHERE scope=? AND expires<=? ORDER BY expires LIMIT ?)',
          )
          .run(scope, now, limit).changes,
      );
    },
    rotate(limit) {
      limitCheck(limit);
      db.exec('BEGIN IMMEDIATE');
      try {
        let changed = 0;
        for (const row of rows()) {
          if (changed === limit) break;
          if (
            open(row, [activeKey]) &&
            (!versioned || row.payload.startsWith('v1.' + ring.active + '.'))
          )
            continue;
          const plain = open(row, [activeKey, ...oldKeys]);
          if (!plain) throw Error('Browser state key mismatch');
          db.prepare(
            'UPDATE console_browser_state SET payload=? WHERE scope=? AND kind=? AND id=?',
          ).run(seal(row, plain), scope, row.kind, row.id);
          changed++;
        }
        if (changed)
          db.prepare('INSERT INTO console_browser_key_audit(scope,rotated,at) VALUES(?,?,?)').run(
            scope,
            changed,
            Date.now(),
          );
        db.exec('COMMIT');
        return changed;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    ready() {
      try {
        return rows().every((row) => Boolean(open(row, [activeKey, ...oldKeys])));
      } catch {
        return false;
      }
    },
    get(kind, id, now) {
      return decode(kind, id, query(kind, id), now);
    },
    take(kind, id, now) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = query(kind, id);
        const entry = decode(kind, id, row, now);
        // A misconfigured key must not consume another worker's valid pending state.
        if (entry || (row && row.expires <= now)) this.remove(kind, id);
        db.exec('COMMIT');
        return entry;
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
        if (
          kind === 'session' &&
          db
            .prepare('SELECT 1 FROM console_revoked_sessions WHERE scope=? AND id=? AND expires>?')
            .get(scope, digest(id), now)
        ) {
          db.exec('COMMIT');
          return false;
        }
        if (kind === 'session') {
          const session = entry as Entries['session'];
          if (
            (session.subject && session.principalEpoch !== this.principalEpoch(session.subject)) ||
            (session.handle &&
              db
                .prepare(
                  'SELECT 1 FROM console_revoked_sessions WHERE scope=? AND id=? AND expires>?',
                )
                .get(scope, digest(sessionHandleKey(session.handle)), now))
          ) {
            db.exec('COMMIT');
            return false;
          }
        }
        const count = db
          .prepare('SELECT COUNT(*) AS total FROM console_browser_state WHERE scope=? AND kind=?')
          .get(scope, kind) as { total: number };
        if (count.total >= 200 || query(kind, id) || entry.expires <= now) {
          db.exec('COMMIT');
          return false;
        }
        const payload = seal(
          { kind, id: digest(id), expires: entry.expires },
          Buffer.from(JSON.stringify(entry)),
        );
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
