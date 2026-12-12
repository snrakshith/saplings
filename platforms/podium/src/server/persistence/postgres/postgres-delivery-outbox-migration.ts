export const postgresDeliveryOutboxMigration=`
CREATE TABLE console_pg_delivery_outbox (
 project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL CHECK(environment IN ('development','staging','production','test')),
 event_key text NOT NULL,kind text NOT NULL CHECK(kind IN ('website','runtime')),resource_id text NOT NULL,status text NOT NULL,revision bigint NOT NULL,at bigint NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','delivered','dead')),attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 available_at bigint NOT NULL DEFAULT 0,lease_token text,lease_until bigint,
 PRIMARY KEY(project_id,tenant_id,environment,event_key),FOREIGN KEY(project_id,tenant_id) REFERENCES console_pg_tenants(project_id,id)
);
CREATE INDEX console_pg_delivery_outbox_queue ON console_pg_delivery_outbox(project_id,tenant_id,environment,state,available_at,at,event_key);
CREATE FUNCTION console_pg_record_website_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO console_pg_delivery_outbox(project_id,tenant_id,environment,event_key,kind,resource_id,status,revision,at)
 VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,'website:'||NEW.sequence,'website',NEW.release_id,NEW.status,NEW.sequence,NEW.at);
 RETURN NEW;
END;
$$;
CREATE TRIGGER console_pg_website_outbox AFTER INSERT ON console_pg_website_events FOR EACH ROW EXECUTE FUNCTION console_pg_record_website_outbox();
CREATE FUNCTION console_pg_record_runtime_outbox() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO console_pg_delivery_outbox(project_id,tenant_id,environment,event_key,kind,resource_id,status,revision,at)
 VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,'runtime:'||NEW.id||':'||NEW.revision,'runtime',NEW.id,NEW.status,NEW.revision,NEW.at);
 RETURN NEW;
END;
$$;
CREATE TRIGGER console_pg_runtime_outbox AFTER INSERT ON console_pg_runtime_events FOR EACH ROW EXECUTE FUNCTION console_pg_record_runtime_outbox();
`;
