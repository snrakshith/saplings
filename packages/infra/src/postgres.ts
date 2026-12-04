import type { DeploymentRecord, DeploymentStore } from './lifecycle.js';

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

export interface DeploymentSql {
  query(
    sql: string,
    parameters: readonly unknown[],
  ): Promise<{ rows: readonly { record?: unknown }[]; rowCount: number | null }>;
}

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
