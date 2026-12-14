export const postgresPreviewLifecycleMigration=`
CREATE TABLE console_pg_website_preview_lifecycle (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','test')),
 preview text NOT NULL,repository text NOT NULL,observed_at bigint NOT NULL,state text NOT NULL CHECK(state IN ('open','closed')),requires_selection boolean NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,preview),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id)
);
`;
