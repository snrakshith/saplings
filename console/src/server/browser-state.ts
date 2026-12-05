import { browserKeyring, stateDigest, sealState, openState, type Keyring } from './browser-keyring.js';
import type { DatabaseSync } from 'node:sqlite';

export type BrowserEntries = {
  pending: { state: string; verifier: string; expires: number };
  session: { token: string; expires: number };
};
type Kind = keyof BrowserEntries;
export interface BrowserStateStore {
  get<K extends Kind>(kind: K, id: string, now: number): BrowserEntries[K] | undefined;
  take<K extends Kind>(kind: K, id: string, now: number): BrowserEntries[K] | undefined;
  remove(kind: Kind, id: string): void;
  rotate(id:string,nextId:string,now:number): boolean;
  put<K extends Kind>(kind: K, id: string, entry: BrowserEntries[K], now: number): boolean;
}

export function memoryBrowserState(): BrowserStateStore {
  const maps: { [K in Kind]: Map<string, BrowserEntries[K]> } = {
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
    rotate(id,nextId,now){const entry=this.get('session',id,now);if(!entry||id===nextId||maps.session.has(nextId))return false;maps.session.delete(id);maps.session.set(nextId,entry);return true;},
    put(kind, id, entry, now) {
      const map = maps[kind];
      for (const [key, row] of map) if (row.expires <= now) map.delete(key);
      if (map.size >= 200 || map.has(id) || entry.expires<=now) return false;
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
): BrowserStateStore {
  if(!scope)throw Error('Browser state requires a scope.');
  const ring=browserKeyring(key),digest=stateDigest;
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
  ): BrowserEntries[K] | undefined {
    if (!row || row.expires <= now) return undefined;
    return openState<BrowserEntries[K]>(ring,scope,kind,id,row.expires,row.payload);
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
    rotate(id,nextId,now){
      if(id===nextId)return false;
      db.exec('BEGIN IMMEDIATE');
      try{
        const value=decode('session',id,query('session',id),now);
        if(!value||query('session',nextId)){db.exec('COMMIT');return false;}
        const payload=sealState(ring,scope,'session',nextId,value.expires,value);
        this.remove('session',id);
        db.prepare('INSERT INTO console_browser_state(scope,kind,id,expires,payload) VALUES(?,?,?,?,?)').run(scope,'session',digest(nextId),value.expires,payload);
        db.exec('COMMIT');return true;
      }catch(error){db.exec('ROLLBACK');throw error;}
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
        if (count.total >= 200 || query(kind,id) || entry.expires<=now) {
          db.exec('COMMIT');
          return false;
        }
        const payload=sealState(ring,scope,kind,id,entry.expires,entry);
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
