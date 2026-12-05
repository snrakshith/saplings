export interface Project {
  id: string;
  name: string;
}

export interface TenantSummary {
  id: string;
  name: string;
}

export interface ProjectSummary extends Project {
  tenants: TenantSummary[];
}

export type ConsoleRole = 'admin' | 'viewer' | 'editor' | 'operator';
export interface ConsoleSession {
  id: string;
  role: ConsoleRole;
  environments?: readonly string[];
}
export interface ConsoleAuditEvent {
  id: number;
  at: string;
  actor: string;
  method: string;
  action: string;
  project: string | null;
  tenant: string | null;
  environment: string | null;
  status: number | null;
  requestId: string;
}

/** Verified application customer identity; not a local console grant. */
export interface CustomerSession {
  actorId: string;
  tenantId: string;
}

export interface ManagedConsoleGrant {
  id: string;
  label: string;
  role: Exclude<ConsoleRole, 'admin'>;
  projects: string[];
  environments: string[];
  expiresAt: number;
  createdAt: number;
  revokedAt: number | null;
}

export interface ManagedConsoleGrantInput {
  label: string;
  role: ManagedConsoleGrant['role'];
  projects: string[];
  environments: string[];
  ttlHours: number;
}

/** Non-secret selected workspace scope; not an authorization grant. */
export interface ConsoleWorkspaceContext {
  projectId: string;
  tenantId?: string;
  environment: string;
}
