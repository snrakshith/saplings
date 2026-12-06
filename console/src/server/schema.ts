export const consoleSchema = `
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS tenants (
  project_id TEXT NOT NULL REFERENCES projects(id),
  id TEXT NOT NULL, name TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  config TEXT NOT NULL CHECK (json_valid(config)),
  PRIMARY KEY (project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS tenant_setup (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, domain TEXT NOT NULL,
  revision INTEGER NOT NULL,
  settings TEXT NOT NULL CHECK (json_valid(settings)),
  PRIMARY KEY (project_id, tenant_id, domain),
  FOREIGN KEY (project_id, tenant_id) REFERENCES tenants(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS environment_setup (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
  domain TEXT NOT NULL, revision INTEGER NOT NULL,
  settings TEXT NOT NULL CHECK (json_valid(settings)),
  CHECK (environment IN ('development', 'staging', 'production', 'test')),
  PRIMARY KEY (project_id, tenant_id, environment, domain),
  FOREIGN KEY (project_id, tenant_id) REFERENCES tenants(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS environment_platform (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
  revision INTEGER NOT NULL, config TEXT NOT NULL CHECK (json_valid(config)),
  CHECK (environment IN ('development', 'staging', 'production', 'test')),
  PRIMARY KEY (project_id, tenant_id, environment),
  FOREIGN KEY (project_id, tenant_id) REFERENCES tenants(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS platform_reviews (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
  digest TEXT NOT NULL, revision INTEGER NOT NULL, requested_by TEXT NOT NULL,
  requested_at TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  decided_by TEXT, decided_at TEXT,
  PRIMARY KEY (project_id, tenant_id, environment, digest),
  FOREIGN KEY (project_id, tenant_id, environment) REFERENCES environment_platform(project_id, tenant_id, environment)
) STRICT;
CREATE TABLE IF NOT EXISTS platform_promotions (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, environment TEXT NOT NULL,
  target_revision INTEGER NOT NULL, source_environment TEXT NOT NULL,
  source_revision INTEGER NOT NULL, source_digest TEXT NOT NULL,
  actor TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, tenant_id, environment, target_revision),
  FOREIGN KEY (project_id, tenant_id, environment) REFERENCES environment_platform(project_id, tenant_id, environment)
) STRICT;
CREATE TABLE IF NOT EXISTS console_operator_grants (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, role TEXT NOT NULL,
  projects TEXT NOT NULL CHECK (json_valid(projects)),
  environments TEXT NOT NULL CHECK (json_valid(environments)),
  digest TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  CHECK (role IN ('viewer','editor','operator'))
) STRICT;
CREATE TABLE IF NOT EXISTS console_audit (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, actor TEXT NOT NULL, method TEXT NOT NULL,
  action TEXT NOT NULL, project TEXT, tenant TEXT, environment TEXT, status INTEGER,
  request_id TEXT NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS console_audit_no_update BEFORE UPDATE ON console_audit
BEGIN SELECT RAISE(ABORT, 'console audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS console_audit_no_delete BEFORE DELETE ON console_audit
BEGIN SELECT RAISE(ABORT, 'console audit is append-only'); END;
CREATE TABLE IF NOT EXISTS sample_imports (
  project_id TEXT NOT NULL, tenant_id TEXT NOT NULL,
  revisions TEXT NOT NULL CHECK (json_valid(revisions)),
  PRIMARY KEY (project_id, tenant_id),
  FOREIGN KEY (project_id, tenant_id) REFERENCES tenants(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS console_browser_state (
  scope TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('pending','session')),
  id TEXT NOT NULL, expires INTEGER NOT NULL, payload TEXT NOT NULL,
  PRIMARY KEY (scope, kind, id)
) STRICT;
CREATE INDEX IF NOT EXISTS console_browser_state_expiry ON console_browser_state(scope, expires);
CREATE TABLE IF NOT EXISTS software_releases (
  project_id TEXT NOT NULL REFERENCES projects(id), id TEXT NOT NULL,
  name TEXT NOT NULL, version TEXT NOT NULL, owner TEXT NOT NULL,
  profile TEXT NOT NULL, digest TEXT NOT NULL, file_count INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('draft','published','archived')),
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, decided_by TEXT, decided_at TEXT,
  PRIMARY KEY (project_id, id), UNIQUE (project_id, name, version)
) STRICT;
CREATE TABLE IF NOT EXISTS software_release_sources (
  project_id TEXT NOT NULL, release_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (json_valid(plan)),
  PRIMARY KEY (project_id, release_id),
  FOREIGN KEY (project_id, release_id) REFERENCES software_releases(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS software_release_events (
  project_id TEXT NOT NULL, release_id TEXT NOT NULL,
  revision INTEGER NOT NULL, action TEXT NOT NULL CHECK (action IN ('create','publish','archive')),
  actor TEXT NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (project_id, release_id, revision),
  FOREIGN KEY (project_id, release_id) REFERENCES software_releases(project_id, id)
) STRICT;
CREATE TABLE IF NOT EXISTS customer_preferences (
  tenant_id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS customer_requests (
  tenant_id TEXT NOT NULL, id TEXT NOT NULL, subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('submitted','withdrawn')), created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
) STRICT;
CREATE INDEX IF NOT EXISTS customer_request_history ON customer_requests(tenant_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS customer_open_requests ON customer_requests(tenant_id) WHERE status = 'submitted';
CREATE TABLE IF NOT EXISTS customer_operations (
  tenant_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL, key TEXT NOT NULL,
  digest TEXT NOT NULL, response TEXT NOT NULL CHECK (json_valid(response)),
  PRIMARY KEY (tenant_id, actor_id, operation, key)
) STRICT;
CREATE TABLE IF NOT EXISTS customer_audit (
  id INTEGER PRIMARY KEY, tenant_id TEXT NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS customer_actor_audit ON customer_audit(tenant_id, actor_id, id DESC);
CREATE TRIGGER IF NOT EXISTS customer_audit_no_update BEFORE UPDATE ON customer_audit
BEGIN SELECT RAISE(ABORT, 'customer audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS customer_audit_no_delete BEFORE DELETE ON customer_audit
BEGIN SELECT RAISE(ABORT, 'customer audit is append-only'); END;
`;
