/** T01 canonical service metadata, not a provider credential or service authorization. */
export const postgresAltairServiceMigration=`
CREATE TABLE console_pg_altair_services(
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id text NOT NULL,profile jsonb NOT NULL CHECK(jsonb_typeof(profile)='object' AND COALESCE(profile->>'id'=id,false)),created_at bigint NOT NULL,created_by text NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id) ON DELETE CASCADE
);
CREATE FUNCTION console_pg_altair_service_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Altair service identity is immutable'; END; $$;
CREATE TRIGGER console_pg_altair_service_immutable BEFORE UPDATE ON console_pg_altair_services FOR EACH ROW EXECUTE FUNCTION console_pg_altair_service_immutable();
ALTER TABLE console_pg_runtime_operations ADD COLUMN service_reference text GENERATED ALWAYS AS (plan->'spec'->>'serviceId') STORED;
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_service_scope_fk FOREIGN KEY(project_id,tenant_id,environment,service_reference) REFERENCES console_pg_altair_services(project_id,tenant_id,environment,id);
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_service_kind CHECK(service_reference IS NULL OR (domain='altair' AND plan->>'kind' IN ('database','scheduled-job')));
CREATE INDEX console_pg_runtime_service_scope ON console_pg_runtime_operations(project_id,tenant_id,environment,service_reference);
`;
