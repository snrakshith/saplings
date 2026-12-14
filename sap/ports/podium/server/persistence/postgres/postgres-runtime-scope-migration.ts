export const postgresRuntimeScopeMigration=`
ALTER TABLE console_pg_runtime_operations ADD COLUMN resource_reference text GENERATED ALWAYS AS (plan->'spec'->>'resourceId') STORED;
ALTER TABLE console_pg_runtime_operations ADD COLUMN backup_reference text GENERATED ALWAYS AS (plan->'spec'->>'backupId') STORED;
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_resource_scope_fk FOREIGN KEY(project_id,tenant_id,environment,resource_reference) REFERENCES console_pg_runtime_operations(project_id,tenant_id,environment,id);
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_backup_scope_fk FOREIGN KEY(project_id,tenant_id,environment,backup_reference) REFERENCES console_pg_runtime_operations(project_id,tenant_id,environment,id);
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_reference_required CHECK ((plan->>'kind' NOT IN ('backup','restore','resize','rotate','delete') OR resource_reference IS NOT NULL) AND (plan->>'kind'<>'restore' OR backup_reference IS NOT NULL));
CREATE INDEX console_pg_runtime_name_scope ON console_pg_runtime_operations(project_id,tenant_id,environment,domain,(plan->>'kind'),(plan->>'name'),status);
CREATE INDEX console_pg_runtime_resource_scope ON console_pg_runtime_operations(project_id,tenant_id,environment,domain,(plan->'spec'->>'resourceId'),status);
CREATE INDEX console_pg_runtime_restore_scope ON console_pg_runtime_operations(project_id,tenant_id,environment,domain,(plan->'spec'->>'targetName'),status);
CREATE FUNCTION console_pg_runtime_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (OLD.project_id,OLD.tenant_id,OLD.environment,OLD.id,OLD.domain,OLD.plan,OLD.digest) IS DISTINCT FROM (NEW.project_id,NEW.tenant_id,NEW.environment,NEW.id,NEW.domain,NEW.plan,NEW.digest) THEN
   RAISE EXCEPTION 'Runtime operation identity and plan are immutable';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.plan->>'kind' IN ('backup','restore','resize','rotate','delete') AND NOT EXISTS(
  SELECT 1 FROM console_pg_runtime_operations r WHERE r.project_id=NEW.project_id AND r.tenant_id=NEW.tenant_id AND r.environment=NEW.environment AND r.domain='altair' AND r.id=NEW.plan->'spec'->>'resourceId' AND r.plan->>'kind'='database' AND r.status='succeeded'
 ) THEN RAISE EXCEPTION 'Scoped verified database required'; END IF;
 IF NEW.plan->>'kind'='restore' AND NOT EXISTS(
  SELECT 1 FROM console_pg_runtime_operations b WHERE b.project_id=NEW.project_id AND b.tenant_id=NEW.tenant_id AND b.environment=NEW.environment AND b.domain='altair' AND b.id=NEW.plan->'spec'->>'backupId' AND b.plan->>'kind'='backup' AND b.status='succeeded' AND b.plan->'spec'->>'resourceId'=NEW.plan->'spec'->>'resourceId'
 ) THEN RAISE EXCEPTION 'Scoped verified backup required'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER console_pg_runtime_scope_guard BEFORE INSERT OR UPDATE OF project_id,tenant_id,environment,id,domain,plan,digest ON console_pg_runtime_operations FOR EACH ROW EXECUTE FUNCTION console_pg_runtime_scope_guard();
`;
