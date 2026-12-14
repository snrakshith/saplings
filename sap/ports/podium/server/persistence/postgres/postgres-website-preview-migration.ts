export const postgresWebsitePreviewMigration = `
CREATE TABLE console_pg_website_previews (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','test')),
 preview text NOT NULL,revision bigint NOT NULL CHECK(revision>0),release_id text,retired boolean NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,preview),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id),
 CHECK((retired AND release_id IS NULL) OR (NOT retired AND release_id IS NOT NULL))
);
`;
