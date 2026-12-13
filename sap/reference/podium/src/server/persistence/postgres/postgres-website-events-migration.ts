export const postgresWebsiteEventsMigration = `
CREATE TABLE console_pg_website_events (
 sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,project_id text NOT NULL,tenant_id text NOT NULL,environment text NOT NULL,
 release_id text NOT NULL,status text NOT NULL,attempt integer NOT NULL,at bigint NOT NULL,
 FOREIGN KEY(project_id,tenant_id,environment,release_id) REFERENCES console_pg_website_releases(project_id,tenant_id,environment,id) ON DELETE CASCADE
);
CREATE INDEX console_pg_website_events_scope ON console_pg_website_events(project_id,tenant_id,environment,release_id,sequence);
CREATE FUNCTION console_pg_record_website_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO console_pg_website_events(project_id,tenant_id,environment,release_id,status,attempt,at) VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,NEW.id,NEW.status,NEW.attempts,NEW.created_at);
 ELSIF OLD.status IS DISTINCT FROM NEW.status OR OLD.attempts IS DISTINCT FROM NEW.attempts THEN
  INSERT INTO console_pg_website_events(project_id,tenant_id,environment,release_id,status,attempt,at) VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,NEW.id,NEW.status,NEW.attempts,floor(extract(epoch FROM clock_timestamp())*1000)::bigint);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER console_pg_website_event AFTER INSERT OR UPDATE OF status,attempts ON console_pg_website_releases FOR EACH ROW EXECUTE FUNCTION console_pg_record_website_event();
`;
