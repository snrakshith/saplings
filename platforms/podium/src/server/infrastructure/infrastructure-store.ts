import { createHash } from 'node:crypto';
import { deploymentDispatchJournal } from './infrastructure-dispatch.js';
import type { DatabaseSync } from 'node:sqlite';
import {
  deploymentKey,
  validateWorkload,
  type DeploymentProvider,
  type DeploymentRecord,
  type DeploymentStore,
  type DriftObservation,
  type DeploymentTarget,
} from '@saplings/infra';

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
CREATE TABLE IF NOT EXISTS infrastructure_drift (
  target_key TEXT PRIMARY KEY,
  observed_at TEXT NOT NULL,
  observation TEXT NOT NULL CHECK (json_valid(observation))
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
export function consoleInfrastructureStore(db: DatabaseSync) {
  db.exec(infrastructureSchema);
  const journal = deploymentDispatchJournal(db);
  const store: DeploymentStore & {
    history(key: string, after: number, limit: number): DeploymentRecord[];
  } = {
    history(key, after, limit) {
      if (
        !Number.isSafeInteger(after) ||
        after < 0 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 101
      )
        throw Error('Invalid history bounds');
      return db
        .prepare(
          'SELECT record FROM infrastructure_history WHERE target_key = ? AND revision > ? ORDER BY revision ASC LIMIT ?',
        )
        .all(key, after, limit)
        .map((row) => JSON.parse(String(row.record)) as DeploymentRecord);
    },
    async get(key) {
      const row = db
        .prepare('SELECT record FROM infrastructure_deployments WHERE target_key = ?')
        .get(key);
      return row ? (JSON.parse(String(row.record)) as DeploymentRecord) : undefined;
    },
    async compareAndSwap(key, expected, next) {
      return compareAndSwap(key, expected, next);
    },
  };
  function compareAndSwap(
    key: string,
    expected: number | undefined,
    next: DeploymentRecord,
    beforeCommit?: () => void,
  ) {
    if (deploymentKey(next.target) !== key) throw Error('Deployment scope mismatch');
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
    if (Number(result.changes) !== 1) return false;
    beforeCommit?.();
    return true;
  }
  return {
    ...store,
    // Bounded, target-scoped successful history. Recovery never guesses from a caller's image.
    recentDeployed(key: string, before: number, limit = 100): DeploymentRecord[] {
      if (
        !Number.isSafeInteger(before) ||
        before < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
      )
        throw Error('Invalid lineage bounds');
      return db
        .prepare(
          "SELECT record FROM infrastructure_history WHERE target_key=? AND revision<=? AND json_extract(record,'$.status')='deployed' ORDER BY revision DESC LIMIT ?",
        )
        .all(key, before, limit)
        .map((row) => JSON.parse(String(row.record)) as DeploymentRecord);
    },
    historyRevision(key: string, revision: number): DeploymentRecord | undefined {
      if (!Number.isSafeInteger(revision) || revision < 1) throw Error('Invalid history revision');
      const row = db
        .prepare('SELECT record FROM infrastructure_history WHERE target_key=? AND revision=?')
        .get(key, revision);
      return row ? (JSON.parse(String(row.record)) as DeploymentRecord) : undefined;
    },
    withDispatchJournal(provider: DeploymentProvider): DeploymentProvider {
      return {
        ...provider,
        async apply(target, workload, operationId, bindingIdentity) {
          const key = deploymentKey(target),
            validated = validateWorkload(workload);
          const fingerprint = createHash('sha256')
            .update(JSON.stringify([key, validated, bindingIdentity ?? null]))
            .digest('hex');
          await journal.dispatch(
            key,
            operationId,
            fingerprint,
            () => {
              const raw = db
                .prepare('SELECT record FROM infrastructure_deployments WHERE target_key=?')
                .get(key);
              const current = raw
                ? (JSON.parse(String(raw.record)) as DeploymentRecord)
                : undefined;
              if (
                !current ||
                current.status !== 'applying' ||
                current.operationId !== operationId ||
                deploymentKey(current.target) !== key ||
                current.bindingIdentity !== bindingIdentity ||
                JSON.stringify(validateWorkload(current.workload)) !== JSON.stringify(validated)
              )
                throw Error('Current deployment dispatch claim required');
            },
            () => provider.apply(target, validated, operationId, bindingIdentity),
          );
        },
      };
    },
    withProposalLink(link: (key: string, next: DeploymentRecord) => void): DeploymentStore {
      return {
        get: store.get,
        async compareAndSwap(key, expected, next) {
          if (next.status !== 'proposed') throw Error('Proposal-only persistence boundary');
          db.exec('BEGIN IMMEDIATE');
          try {
            const saved = compareAndSwap(key, expected, next, () => link(key, next));
            db.exec('COMMIT');
            return saved;
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        },
      };
    },
  };
}

/** Bounded latest observation per configured target; no Secret or raw cluster object is stored. */
export function consoleDriftStore(db: DatabaseSync) {
  return {
    record(observation: DriftObservation, observedAt: string) {
      db.prepare(
        'INSERT INTO infrastructure_drift (target_key, observed_at, observation) VALUES (?, ?, ?) ON CONFLICT(target_key) DO UPDATE SET observed_at = excluded.observed_at, observation = excluded.observation WHERE excluded.observed_at >= infrastructure_drift.observed_at',
      ).run(deploymentKey(observation.target), observedAt, JSON.stringify(observation));
    },
    latest(target: DeploymentTarget) {
      const row = db
        .prepare('SELECT observed_at, observation FROM infrastructure_drift WHERE target_key = ?')
        .get(deploymentKey(target));
      if (!row) return undefined;
      return {
        observedAt: String(row.observed_at),
        observation: JSON.parse(String(row.observation)) as DriftObservation,
      };
    },
  };
}
