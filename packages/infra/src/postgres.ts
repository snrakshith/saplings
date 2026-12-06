import type { DeploymentSql } from '@saplings/types/infra';
export type { DeploymentSql } from '@saplings/types/infra';

import {
  deploymentKey,
  type DeploymentProvider,
  type DeploymentRecord,
  type DeploymentStore,
} from './lifecycle.js';
import { validateWorkload } from './workload.js';

/** Apply this migration once using a privileged migration identity, not the runtime role. */
export const deploymentStateMigration = `
CREATE TABLE IF NOT EXISTS saplings_infra_deployments (
  target_key text PRIMARY KEY,
  revision bigint NOT NULL CHECK (revision > 0),
  record jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS saplings_infra_deployment_history (
  target_key text NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  record jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target_key, revision)
);
`;

/** Single-row atomic CAS; the host supplies its own pool and least-privilege DB credentials. */
export function createPostgresDeploymentStore(sql: DeploymentSql): DeploymentStore {
  return {
    async get(key) {
      const result = await sql.query(
        'SELECT record FROM saplings_infra_deployments WHERE target_key = $1',
        [key],
      );
      return result.rows[0]?.record as DeploymentRecord | undefined;
    },
    async compareAndSwap(key, expected, next) {
      if (next.revision !== (expected ?? 0) + 1) throw Error('Invalid state revision');
      const record = JSON.stringify(next);
      const result =
        expected === undefined
          ? await sql.query(
              'WITH changed AS (INSERT INTO saplings_infra_deployments (target_key, revision, record) VALUES ($1, $2, $3::jsonb) ON CONFLICT (target_key) DO NOTHING RETURNING target_key, revision, record) INSERT INTO saplings_infra_deployment_history (target_key, revision, record) SELECT target_key, revision, record FROM changed',
              [key, next.revision, record],
            )
          : await sql.query(
              'WITH changed AS (UPDATE saplings_infra_deployments SET revision = $2, record = $3::jsonb WHERE target_key = $1 AND revision = $4 RETURNING target_key, revision, record) INSERT INTO saplings_infra_deployment_history (target_key, revision, record) SELECT target_key, revision, record FROM changed',
              [key, next.revision, record, expected],
            );
      return result.rowCount === 1;
    },
  };
}

/** Additive migration for a multi-host provider dispatch journal. Use the same
 * PostgreSQL database as createPostgresDeploymentStore, not a local replica. */
export const deploymentDispatchMigration = `
CREATE TABLE IF NOT EXISTS saplings_infra_dispatches (
  target_key text NOT NULL REFERENCES saplings_infra_deployments(target_key),
  operation_id text NOT NULL,
  fingerprint jsonb NOT NULL,
  state text NOT NULL CHECK(state IN ('claimed','completed','unknown')),
  PRIMARY KEY(target_key,operation_id)
);
`;

/** At-most-once dispatch across independent hosts. A committed claim is never
 * reclaimed on timeout or process loss; authoritative provider observation and
 * external worker fencing are required. No network work holds a DB lock. */
export function withPostgresDeploymentDispatch(
  sql: DeploymentSql,
  provider: DeploymentProvider,
): DeploymentProvider {
  return {
    ...provider,
    async apply(target, workload, operationId, bindingIdentity) {
      const key = deploymentKey(target),
        validated = validateWorkload(workload);
      if (
        !operationId ||
        operationId.length > 768 ||
        validated.name !== target.name ||
        validated.namespace !== target.namespace ||
        validated.environment !== target.environment
      )
        throw Error('Invalid dispatch identity');
      const fingerprint = JSON.stringify([validated, bindingIdentity ?? null]),
        payload = JSON.stringify(validated);
      const args = [
        key,
        operationId,
        fingerprint,
        payload,
        bindingIdentity ?? null,
        JSON.stringify(target),
      ];
      const claim = await sql.query(
        `WITH claimed_target AS MATERIALIZED (
      SELECT target_key FROM saplings_infra_deployments
      WHERE target_key=$1 AND record->>'status'='applying' AND record->>'operationId'=$2
        AND record->'workload'=$4::jsonb AND (record->>'bindingIdentity') IS NOT DISTINCT FROM $5::text AND record->'target'=$6::jsonb
      FOR UPDATE
    ) INSERT INTO saplings_infra_dispatches(target_key,operation_id,fingerprint,state)
      SELECT target_key,$2,$3::jsonb,'claimed' FROM claimed_target
      ON CONFLICT DO NOTHING RETURNING state AS record`,
        args,
      );
      if (claim.rowCount !== 1) {
        const existing = await sql.query(
          `SELECT d.state AS record FROM saplings_infra_dispatches d
        JOIN saplings_infra_deployments s USING(target_key)
        WHERE d.target_key=$1 AND d.operation_id=$2 AND d.fingerprint=$3::jsonb
          AND s.record->>'status'='applying' AND s.record->>'operationId'=$2
          AND s.record->'workload'=$4::jsonb AND (s.record->>'bindingIdentity') IS NOT DISTINCT FROM $5::text AND s.record->'target'=$6::jsonb`,
          args,
        );
        if (existing.rows[0]?.record === 'completed') return;
        throw Error(
          'Deployment dispatch denied, conflicting or uncertain; reconcile without retry',
        );
      }
      try {
        await provider.apply(target, validated, operationId, bindingIdentity);
      } catch (error) {
        await sql.query(
          "UPDATE saplings_infra_dispatches SET state='unknown' WHERE target_key=$1 AND operation_id=$2 AND fingerprint=$3::jsonb AND state='claimed'",
          args.slice(0, 3),
        );
        throw error;
      }
      const settled = await sql.query(
        "UPDATE saplings_infra_dispatches SET state='completed' WHERE target_key=$1 AND operation_id=$2 AND fingerprint=$3::jsonb AND state='claimed'",
        args.slice(0, 3),
      );
      if (settled.rowCount !== 1) throw Error('Deployment dispatch settlement uncertain');
    },
  };
}
