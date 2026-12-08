import { createHmac, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { LiveOperation } from '../../../project-provisioning.js';
import { InputError } from '../../input.js';

const lifetime = 10 * 60 * 1000;
type Grant = { expires: number; proof: string };
/** Host-only, short-lived background capability. Never return the proof to the browser. */
export function backgroundAuthorization(db: DatabaseSync, hostToken: string, now = Date.now) {
  if (hostToken.length < 32) throw Error('Stable console admin credential required.');
  db.exec(
    'CREATE TABLE IF NOT EXISTS project_provisioning_worker_grants(operation_id TEXT PRIMARY KEY,expires INTEGER NOT NULL,proof TEXT NOT NULL) STRICT',
  );
  const proof = (op: LiveOperation, expires: number) =>
    createHmac('sha256', hostToken)
      .update(
        JSON.stringify([
          'saplings-background-provisioning-v1',
          op.id,
          op.actor,
          op.digest,
          op.snapshotDigest,
          op.input.owner,
          op.input.repository,
          expires,
        ]),
      )
      .digest('hex');
  return {
    grant(actor: string, op: LiveOperation) {
      if (
        actor !== 'local-admin' ||
        op.actor !== actor ||
        op.mode !== 'live' ||
        op.state !== 'queued'
      )
        throw new InputError('Local admin and queued live operation required.', 403);
      const expires = now() + lifetime;
      db.prepare(
        'INSERT INTO project_provisioning_worker_grants VALUES(?,?,?) ON CONFLICT(operation_id) DO UPDATE SET expires=excluded.expires,proof=excluded.proof',
      ).run(op.id, expires, proof(op, expires));
    },
    revoke(actor: string, op: LiveOperation) {
      if (actor !== 'local-admin' || op.actor !== actor || op.mode !== 'live')
        throw new InputError('Local admin and matching live operation required.', 403);
      db.prepare('DELETE FROM project_provisioning_worker_grants WHERE operation_id=?').run(op.id);
    },
    permits(op: LiveOperation) {
      if (op.mode !== 'live' || op.actor !== 'local-admin' || op.state !== 'queued') return false;
      const row = db
        .prepare(
          'SELECT expires,proof FROM project_provisioning_worker_grants WHERE operation_id=?',
        )
        .get(op.id) as Grant | undefined;
      if (
        !row ||
        row.expires <= now() ||
        row.expires > now() + lifetime ||
        !/^[a-f0-9]{64}$/.test(row.proof)
      )
        return false;
      return timingSafeEqual(
        Buffer.from(row.proof, 'hex'),
        Buffer.from(proof(op, row.expires), 'hex'),
      );
    },
    purge() {
      db.prepare('DELETE FROM project_provisioning_worker_grants WHERE expires<=?').run(now());
    },
  };
}
export type BackgroundAuthorization = ReturnType<typeof backgroundAuthorization>;
