import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

type Entries = {
  pending: { state: string; verifier: string; nonce?: string; expires: number };
  session: { token: string; expires: number; oidcVerified?: boolean; subject?: string; principalEpoch?: number; absoluteExpires?: number; accessExpires?: number; mfaAt?: number; refreshToken?: string };
};
type Kind = keyof Entries;
export interface BrowserStateStore {
  readonly durable?: boolean;
  get<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  take<K extends Kind>(kind: K, id: string, now: number): Entries[K] | undefined;
  remove(kind: Kind, id: string): void;
  principalEpoch(subject: string): number;
  revokePrincipal(subject: string): void;
  revokeSession(id:string,now:number):void;
  renew(id: string, now: number, expires: number): boolean;
  put<K extends Kind>(kind: K, id: string, entry: Entries[K], now: number): boolean;
}

export function memoryBrowserState(): BrowserStateStore {
  const maps: { [K in Kind]: Map<string, Entries[K]> } = {
    pending: new Map(),
    session: new Map(),
  };
  const epochs = new Map<string,number>();
  const revoked = new Map<string,number>();
  return {
    revokeSession(id,now) { maps.session.delete(id); for(const [k,at] of revoked)if(at<=now)revoked.delete(k); if(id)revoked.set(id,now+3600000); },
    principalEpoch(subject) { return epochs.get(subject) ?? 0; },
    revokePrincipal(subject) { if (!epochs.has(subject) && epochs.size >= 1000) throw Error('Principal revocation registry full'); epochs.set(subject,(epochs.get(subject)??0)+1); },
    renew(id,now,expires) { const row=this.get('session',id,now); if (!row || !row.subject || row.principalEpoch!==this.principalEpoch(row.subject) || !row.absoluteExpires || !row.accessExpires) return false; const next=Math.min(expires,row.absoluteExpires,row.refreshToken?Infinity:row.accessExpires); if(next<=now)return false; maps.session.set(id,{...row,expires:next});return true; },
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
      if (map.size >= 200 || (kind==='session'&&(revoked.get(id)??0)>now)) return false;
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
  db.exec('CREATE TABLE IF NOT EXISTS console_principal_epochs(scope TEXT NOT NULL, subject_digest TEXT NOT NULL, epoch INTEGER NOT NULL, PRIMARY KEY(scope,subject_digest)) STRICT');
  db.exec('CREATE TABLE IF NOT EXISTS console_revoked_sessions(scope TEXT NOT NULL,id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(scope,id)) STRICT');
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
  function seal(kind:Kind,id:string,entry:Entries[Kind]) {
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(aad(kind,id,entry.expires));
    const encrypted=Buffer.concat([cipher.update(JSON.stringify(entry),'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
  }
  return {
    durable: true,
    revokeSession(id,now) { if(!id)return;db.exec('BEGIN IMMEDIATE');try{db.prepare('DELETE FROM console_revoked_sessions WHERE expires<=?').run(now);db.prepare('INSERT INTO console_revoked_sessions VALUES(?,?,?) ON CONFLICT(scope,id) DO UPDATE SET expires=excluded.expires').run(scope,digest(id),now+3600000);this.remove('session',id);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;} },
    principalEpoch(subject) { return Number(db.prepare('SELECT epoch FROM console_principal_epochs WHERE scope=? AND subject_digest=?').get(scope,digest(subject))?.epoch??0); },
    revokePrincipal(subject) { db.prepare('INSERT INTO console_principal_epochs VALUES(?,?,1) ON CONFLICT(scope,subject_digest) DO UPDATE SET epoch=epoch+1').run(scope,digest(subject)); },
    renew(id,now,expires) { db.exec('BEGIN IMMEDIATE'); try { const row=this.get('session',id,now); if(!row||!row.subject||row.principalEpoch!==this.principalEpoch(row.subject)||!row.absoluteExpires||!row.accessExpires) {db.exec('COMMIT');return false;} const next=Math.min(expires,row.absoluteExpires,row.refreshToken?Infinity:row.accessExpires); if(next<=now){db.exec('COMMIT');return false;} const entry={...row,expires:next}; db.prepare('UPDATE console_browser_state SET expires=?,payload=? WHERE scope=? AND kind=\'session\' AND id=?').run(next,seal('session',id,entry),scope,digest(id)); db.exec('COMMIT');return true; } catch(e){db.exec('ROLLBACK');throw e;} },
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
        if(kind==='session'&&db.prepare('SELECT 1 FROM console_revoked_sessions WHERE scope=? AND id=? AND expires>?').get(scope,digest(id),now)){db.exec('COMMIT');return false;}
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
