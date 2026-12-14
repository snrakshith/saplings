import {deliveryOutboxSchema} from './outbox.js';
import {sqliteMobileProfileSchema} from '../flow/mobile-project-profile.js';
import {sqliteAltairServiceSchema} from '../altair/service-profile.js';

export const runtimeSchema = deliveryOutboxSchema+sqliteMobileProfileSchema+sqliteAltairServiceSchema+`
CREATE TABLE IF NOT EXISTS podium_runtime_operations (
 project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL CHECK(environment IN ('development','staging','production','test')),
 id TEXT NOT NULL, domain TEXT NOT NULL CHECK(domain IN ('flow','altair')), idem TEXT NOT NULL, digest TEXT NOT NULL,
 plan TEXT NOT NULL CHECK(json_valid(plan)), status TEXT NOT NULL CHECK(status IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')),
 revision INTEGER NOT NULL CHECK(revision>0), requested_by TEXT NOT NULL, approved_by TEXT,
 created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, outcome TEXT, lease_token TEXT, lease_until INTEGER,
 PRIMARY KEY(project_id,tenant_id,environment,id), UNIQUE(project_id,tenant_id,environment,requested_by,idem),
 FOREIGN KEY(project_id,tenant_id) REFERENCES tenants(project_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS podium_runtime_queue ON podium_runtime_operations(status,created_at,id);
CREATE TRIGGER IF NOT EXISTS podium_runtime_altair_service_scope BEFORE INSERT ON podium_runtime_operations
WHEN json_extract(NEW.plan,'$.spec.serviceId') IS NOT NULL AND (NEW.domain<>'altair' OR json_extract(NEW.plan,'$.kind') NOT IN ('database','scheduled-job') OR NOT EXISTS(SELECT 1 FROM podium_altair_services s WHERE s.project_id=NEW.project_id AND s.tenant_id=NEW.tenant_id AND s.environment=NEW.environment AND s.id=json_extract(NEW.plan,'$.spec.serviceId')))
BEGIN SELECT RAISE(ABORT,'Scoped Altair service required'); END;
CREATE TRIGGER IF NOT EXISTS podium_altair_service_reference_delete BEFORE DELETE ON podium_altair_services
WHEN EXISTS(SELECT 1 FROM podium_runtime_operations o WHERE o.project_id=OLD.project_id AND o.tenant_id=OLD.tenant_id AND o.environment=OLD.environment AND json_extract(o.plan,'$.spec.serviceId')=OLD.id)
BEGIN SELECT RAISE(ABORT,'Altair service is referenced'); END;
CREATE INDEX IF NOT EXISTS podium_runtime_inventory_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,created_at DESC,id DESC);
CREATE TRIGGER IF NOT EXISTS podium_runtime_integrity_insert BEFORE INSERT ON podium_runtime_operations
WHEN COALESCE((NEW.domain='flow' AND json_extract(NEW.plan,'$.kind') IN ('mobile','container')) OR
 (NEW.domain='altair' AND json_extract(NEW.plan,'$.kind') IN ('database','scheduled-job','backup','restore','resize','rotate','delete')),0)=0
 OR NOT ((NEW.status='running' AND NEW.lease_token IS NOT NULL AND NEW.lease_token<>'' AND NEW.lease_until IS NOT NULL)
 OR (NEW.status<>'running' AND NEW.lease_token IS NULL AND NEW.lease_until IS NULL))
 OR (NEW.approved_by IS NOT NULL AND NEW.approved_by=NEW.requested_by)
BEGIN SELECT RAISE(ABORT,'Invalid runtime journal invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_integrity_update BEFORE UPDATE ON podium_runtime_operations
WHEN COALESCE((NEW.domain='flow' AND json_extract(NEW.plan,'$.kind') IN ('mobile','container')) OR
 (NEW.domain='altair' AND json_extract(NEW.plan,'$.kind') IN ('database','scheduled-job','backup','restore','resize','rotate','delete')),0)=0
 OR NOT ((NEW.status='running' AND NEW.lease_token IS NOT NULL AND NEW.lease_token<>'' AND NEW.lease_until IS NOT NULL)
 OR (NEW.status<>'running' AND NEW.lease_token IS NULL AND NEW.lease_until IS NULL))
 OR (NEW.approved_by IS NOT NULL AND NEW.approved_by=NEW.requested_by)
BEGIN SELECT RAISE(ABORT,'Invalid runtime journal invariant'); END;
CREATE TABLE IF NOT EXISTS podium_runtime_events (
 project_id TEXT NOT NULL,tenant_id TEXT NOT NULL,environment TEXT NOT NULL,id TEXT NOT NULL,
 revision INTEGER NOT NULL,status TEXT NOT NULL,actor TEXT NOT NULL,at INTEGER NOT NULL,
 PRIMARY KEY(project_id,tenant_id,environment,id,revision),
 FOREIGN KEY(project_id,tenant_id,environment,id) REFERENCES podium_runtime_operations(project_id,tenant_id,environment,id)
) STRICT;
CREATE INDEX IF NOT EXISTS podium_runtime_events_scope_activity ON podium_runtime_events(project_id,tenant_id,environment,at DESC,id DESC,revision DESC);
CREATE TRIGGER IF NOT EXISTS podium_runtime_event_integrity_insert BEFORE INSERT ON podium_runtime_events
WHEN NEW.revision<=0 OR NEW.status NOT IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')
BEGIN SELECT RAISE(ABORT,'Invalid runtime event invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_event_integrity_update BEFORE UPDATE ON podium_runtime_events
WHEN NEW.revision<=0 OR NEW.status NOT IN ('proposed','approved','cancelled','running','succeeded','failed','unknown')
BEGIN SELECT RAISE(ABORT,'Invalid runtime event invariant'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_outbox AFTER INSERT ON podium_runtime_events
BEGIN
 INSERT INTO podium_delivery_outbox(project_id,tenant_id,environment,event_key,kind,resource_id,status,revision,at)
 VALUES(NEW.project_id,NEW.tenant_id,NEW.environment,'runtime:'||NEW.id||':'||NEW.revision,'runtime',NEW.id,NEW.status,NEW.revision,NEW.at);
END;
CREATE INDEX IF NOT EXISTS podium_runtime_name_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.kind'),json_extract(plan,'$.name'),status);
CREATE INDEX IF NOT EXISTS podium_runtime_resource_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.spec.resourceId'),status);
CREATE INDEX IF NOT EXISTS podium_runtime_restore_scope ON podium_runtime_operations(project_id,tenant_id,environment,domain,json_extract(plan,'$.spec.targetName'),status);
CREATE TRIGGER IF NOT EXISTS podium_runtime_lifecycle_scope BEFORE INSERT ON podium_runtime_operations
WHEN json_extract(NEW.plan,'$.kind') IN ('backup','restore','resize','rotate','delete')
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM podium_runtime_operations r WHERE r.project_id=NEW.project_id AND r.tenant_id=NEW.tenant_id AND r.environment=NEW.environment AND r.domain='altair' AND r.id=json_extract(NEW.plan,'$.spec.resourceId') AND json_extract(r.plan,'$.kind')='database' AND r.status='succeeded') THEN RAISE(ABORT,'Scoped verified database required') END;
 SELECT CASE WHEN json_extract(NEW.plan,'$.kind')='restore' AND NOT EXISTS(SELECT 1 FROM podium_runtime_operations b WHERE b.project_id=NEW.project_id AND b.tenant_id=NEW.tenant_id AND b.environment=NEW.environment AND b.domain='altair' AND b.id=json_extract(NEW.plan,'$.spec.backupId') AND json_extract(b.plan,'$.kind')='backup' AND b.status='succeeded' AND json_extract(b.plan,'$.spec.resourceId')=json_extract(NEW.plan,'$.spec.resourceId')) THEN RAISE(ABORT,'Scoped verified backup required') END;
END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_immutable_plan BEFORE UPDATE OF project_id,tenant_id,environment,id,domain,plan,digest ON podium_runtime_operations
WHEN OLD.project_id<>NEW.project_id OR OLD.tenant_id<>NEW.tenant_id OR OLD.environment<>NEW.environment OR OLD.id<>NEW.id OR OLD.domain<>NEW.domain OR OLD.plan<>NEW.plan OR OLD.digest<>NEW.digest
BEGIN SELECT RAISE(ABORT,'Runtime operation identity and plan are immutable'); END;
CREATE TRIGGER IF NOT EXISTS podium_runtime_lifecycle_reference_delete BEFORE DELETE ON podium_runtime_operations
WHEN EXISTS(SELECT 1 FROM podium_runtime_operations r WHERE r.project_id=OLD.project_id AND r.tenant_id=OLD.tenant_id AND r.environment=OLD.environment AND (json_extract(r.plan,'$.spec.resourceId')=OLD.id OR json_extract(r.plan,'$.spec.backupId')=OLD.id))
BEGIN SELECT RAISE(ABORT,'Runtime operation is referenced'); END;

`;
