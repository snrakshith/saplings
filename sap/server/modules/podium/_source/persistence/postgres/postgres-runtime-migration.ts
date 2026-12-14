export const postgresRuntimeMigration = `
CREATE TABLE console_pg_runtime_operations (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id text NOT NULL,domain text NOT NULL CHECK(domain IN ('flow','altair')),idem text NOT NULL,digest text NOT NULL,
 plan jsonb NOT NULL CHECK(jsonb_typeof(plan)='object'),status text NOT NULL CHECK(status IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')),
 revision bigint NOT NULL CHECK(revision>0),requested_by text NOT NULL,approved_by text,created_at bigint NOT NULL,updated_at bigint NOT NULL,
 outcome text,lease_token text,lease_until bigint,
 PRIMARY KEY(project_id,tenant_id,environment,id),UNIQUE(project_id,tenant_id,environment,requested_by,idem),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id)
);
CREATE INDEX console_pg_runtime_queue ON console_pg_runtime_operations(project_id,tenant_id,environment,domain,status,created_at,id);
CREATE TABLE console_pg_runtime_events (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,id text NOT NULL,
 revision bigint NOT NULL,status text NOT NULL,actor text NOT NULL,at bigint NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id,revision),
 FOREIGN KEY(project_id,tenant_id,environment,id) REFERENCES console_pg_runtime_operations(project_id,tenant_id,environment,id)
);
`;
