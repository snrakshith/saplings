import type { DeploymentRecord, DeploymentStore } from './lifecycle.js';

/** Apply this migration once using a privileged migration identity, not the runtime role. */
export const deploymentStateMigration = `
CREATE TABLE IF NOT EXISTS saplings_infra_deployments (
  target_key text PRIMARY KEY,
  revision bigint NOT NULL CHECK (revision > 0),
  record jsonb NOT NULL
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
              'INSERT INTO saplings_infra_deployments (target_key, revision, record) VALUES ($1, $2, $3::jsonb) ON CONFLICT (target_key) DO NOTHING',
              [key, next.revision, record],
            )
          : await sql.query(
              'UPDATE saplings_infra_deployments SET revision = $2, record = $3::jsonb WHERE target_key = $1 AND revision = $4',
              [key, next.revision, record, expected],
            );
      return result.rowCount === 1;
    },
  };
}
