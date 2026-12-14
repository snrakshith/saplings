/** Additive migration after the canonical tenant schema. Not a runtime cutover. */
export const postgresWebsiteMigration = `
CREATE TABLE console_pg_website_releases (
 project_id text NOT NULL, tenant_id text NOT NULL, environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id text NOT NULL, idem text NOT NULL, request_hash text NOT NULL, plan jsonb NOT NULL,
 status text NOT NULL CHECK(status IN ('awaiting-approval','queued','running','ready','dead')),
 requested_by text NOT NULL, approved_by text, created_at bigint NOT NULL,
 attempts integer NOT NULL DEFAULT 0, lease_token text, lease_until bigint, manifest jsonb, artifact_prefix text,
 PRIMARY KEY(project_id,tenant_id,environment,id),
 UNIQUE(project_id,tenant_id,environment,requested_by,idem),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id)
);
CREATE TABLE console_pg_website_domains (
 project_id text NOT NULL, tenant_id text NOT NULL, environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 domain text NOT NULL, token text NOT NULL, status text NOT NULL CHECK(status IN ('pending','verified')),
 PRIMARY KEY(project_id,tenant_id,environment,domain),
 FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id)
);
CREATE UNIQUE INDEX console_pg_website_domain_owner ON console_pg_website_domains(domain) WHERE status='verified';
CREATE INDEX console_pg_website_queue ON console_pg_website_releases(status,lease_until,created_at);
CREATE TABLE console_pg_website_targets (
 project_id text NOT NULL, tenant_id text NOT NULL, environment text NOT NULL,
 revision bigint NOT NULL CHECK(revision>0), release_id text NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id)
);
CREATE TABLE console_pg_website_promotions (
 project_id text NOT NULL, tenant_id text NOT NULL, environment text NOT NULL,
 revision bigint NOT NULL, release_id text NOT NULL, actor text NOT NULL, at bigint NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,revision),
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id)
);
`;
