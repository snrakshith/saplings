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
