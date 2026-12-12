export const postgresWebsiteLogsMigration=`
CREATE TABLE console_pg_website_build_logs (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,release_id text NOT NULL,
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3),stage text NOT NULL CHECK(stage IN ('build-started','build-completed','upload-started','upload-verified','attempt-failed')),at bigint NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE,
 UNIQUE(project_id,tenant_id,environment,release_id,attempt,stage)
);
`;
