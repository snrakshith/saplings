export const postgresWebsiteDiagnosticsMigration=`
CREATE TABLE console_pg_website_build_diagnostics (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,release_id text NOT NULL,
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3),code text NOT NULL CHECK(code IN ('source-verified','lockfile-validated','sandbox-validated','build-command-completed','archive-validated','source-rejected','dependencies-failed','compiler-failed','output-invalid','sandbox-failed','runner-failed','upload-failed','settlement-failed','cancelled')),at bigint NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE,
 UNIQUE(project_id,tenant_id,environment,release_id,attempt,code)
);
`;
