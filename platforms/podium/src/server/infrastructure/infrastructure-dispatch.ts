import type { DatabaseSync } from 'node:sqlite';

/** Durable single-host at-most-once dispatch. An interrupted or ambiguous operation
 * stays non-retryable; recovery must inspect actual provider state. No network work
 * runs inside a SQLite transaction. */
export function deploymentDispatchJournal(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS infrastructure_dispatches (
    target_key TEXT NOT NULL, operation_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('claimed','completed','unknown')),
    PRIMARY KEY(target_key,operation_id)
  ) STRICT`);
  return {
    async dispatch(
      key: string,
      operationId: string,
      fingerprint: string,
      assertCurrent: () => void,
      work: () => Promise<void>,
    ) {
      if (
        !key ||
        key.length > 512 ||
        !operationId ||
        operationId.length > 768 ||
        !/^[a-f0-9]{64}$/.test(fingerprint)
      )
        throw Error('Invalid deployment dispatch identity');
      let replay = false;
      db.exec('BEGIN IMMEDIATE');
      try {
        assertCurrent();
        const existing = db
          .prepare(
            'SELECT fingerprint,state FROM infrastructure_dispatches WHERE target_key=? AND operation_id=?',
          )
          .get(key, operationId);
        if (existing) {
          if (existing.fingerprint !== fingerprint)
            throw Error('Deployment dispatch identity conflict');
          if (existing.state !== 'completed')
            throw Error('Deployment dispatch outcome uncertain; reconcile without retry');
          replay = true;
        } else
          db.prepare("INSERT INTO infrastructure_dispatches VALUES(?,?,?,'claimed')").run(
            key,
            operationId,
            fingerprint,
          );
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      if (replay) return;
      try {
        await work();
      } catch (error) {
        db.prepare(
          "UPDATE infrastructure_dispatches SET state='unknown' WHERE target_key=? AND operation_id=? AND fingerprint=? AND state='claimed'",
        ).run(key, operationId, fingerprint);
        throw error;
      }
      const result = db
        .prepare(
          "UPDATE infrastructure_dispatches SET state='completed' WHERE target_key=? AND operation_id=? AND fingerprint=? AND state='claimed'",
        )
        .run(key, operationId, fingerprint);
      if (Number(result.changes) !== 1) throw Error('Deployment dispatch settlement uncertain');
    },
  };
}
