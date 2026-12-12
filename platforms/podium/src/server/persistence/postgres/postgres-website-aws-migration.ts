export const postgresWebsiteAwsMigration=`
CREATE TABLE console_pg_website_aws_dispatch (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,domain text NOT NULL,operation_id text NOT NULL,
 action text NOT NULL CHECK(action IN ('certificate','certificate-validation','distribution','dns','invalidation')),
 fingerprint text NOT NULL,state text NOT NULL CHECK(state IN ('claimed','completed','unknown')),receipt jsonb,
 PRIMARY KEY(project_id,tenant_id,environment,domain,operation_id,action),
 FOREIGN KEY(project_id,tenant_id,environment,domain) REFERENCES console_pg_website_domains(project_id,tenant_id,environment,domain)
);
`;
