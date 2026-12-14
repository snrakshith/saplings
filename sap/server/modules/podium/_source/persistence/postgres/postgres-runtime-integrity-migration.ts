/** PFA-03-03/04: additive, fail-closed durable journal constraints. */
export const postgresRuntimeIntegrityMigration = `
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_domain_kind
 CHECK (COALESCE((domain='flow' AND plan->>'kind' IN ('mobile','container')) OR
  (domain='altair' AND plan->>'kind' IN ('database','scheduled-job','backup','restore','resize','rotate','delete')),false));
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_lease_shape
 CHECK ((status='running' AND lease_token IS NOT NULL AND lease_token<>'' AND lease_until IS NOT NULL)
  OR (status<>'running' AND lease_token IS NULL AND lease_until IS NULL));
ALTER TABLE console_pg_runtime_operations ADD CONSTRAINT console_pg_runtime_independent_approval
 CHECK (approved_by IS NULL OR approved_by<>requested_by);
ALTER TABLE console_pg_runtime_events ADD CONSTRAINT console_pg_runtime_event_shape
 CHECK (revision>0 AND status IN ('proposed','approved','cancelled','running','succeeded','failed','unknown'));
CREATE INDEX console_pg_runtime_events_scope_activity
 ON console_pg_runtime_events(project_id,tenant_id,environment,at DESC,id DESC,revision DESC);
CREATE INDEX console_pg_runtime_inventory_scope
 ON console_pg_runtime_operations(project_id,tenant_id,environment,domain,created_at DESC,id DESC);
`;
