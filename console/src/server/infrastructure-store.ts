import type { DatabaseSync } from 'node:sqlite';
import type { DeploymentRecord, DeploymentStore } from '@saplings/infra';

export const infrastructureSchema = `
CREATE TABLE IF NOT EXISTS infrastructure_deployments (
  target_key TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision > 0),
  record TEXT NOT NULL CHECK (json_valid(record))
) STRICT;
CREATE TABLE IF NOT EXISTS infrastructure_history (
  target_key TEXT NOT NULL,
  revision INTEGER NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (target_key, revision)
) STRICT;
CREATE TRIGGER IF NOT EXISTS infrastructure_history_insert AFTER INSERT ON infrastructure_deployments
BEGIN
  INSERT INTO infrastructure_history (target_key, revision, record)
  VALUES (NEW.target_key, NEW.revision, NEW.record);
END;
CREATE TRIGGER IF NOT EXISTS infrastructure_history_update AFTER UPDATE ON infrastructure_deployments
BEGIN
  INSERT INTO infrastructure_history (target_key, revision, record)
  VALUES (NEW.target_key, NEW.revision, NEW.record);
END;
CREATE TRIGGER IF NOT EXISTS infrastructure_history_no_update BEFORE UPDATE ON infrastructure_history
BEGIN SELECT RAISE(ABORT, 'infrastructure history is append-only'); END;
CREATE TRIGGER IF NOT EXISTS infrastructure_history_no_delete BEFORE DELETE ON infrastructure_history
BEGIN SELECT RAISE(ABORT, 'infrastructure history is append-only'); END;
`;

/** Local console only; multi-host deployments use the SDK PostgreSQL adapter. */
export function consoleInfrastructureStore(db: DatabaseSync): DeploymentStore {
  db.exec(infrastructureSchema);
  return {
    async get(key) {
      const row = db
        .prepare('SELECT record FROM infrastructure_deployments WHERE target_key = ?')
        .get(key);
      return row ? (JSON.parse(String(row.record)) as DeploymentRecord) : undefined;
    },
    async compareAndSwap(key, expected, next) {
      if (next.revision !== (expected ?? 0) + 1) throw Error('Invalid deployment revision');
      const record = JSON.stringify(next);
      const result =
        expected === undefined
          ? db
              .prepare(
                'INSERT INTO infrastructure_deployments (target_key, revision, record) VALUES (?, ?, ?) ON CONFLICT(target_key) DO NOTHING',
              )
              .run(key, next.revision, record)
          : db
              .prepare(
                'UPDATE infrastructure_deployments SET revision = ?, record = ? WHERE target_key = ? AND revision = ?',
              )
              .run(next.revision, record, key, expected);
      return Number(result.changes) === 1;
    },
  };
}
