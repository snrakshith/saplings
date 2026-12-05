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

/** Fixed read operations shared by applications and management clients. */
export const consoleReadOperations = [
  ['health', 'Service health'],
  ['ai', 'Live AI generation'],
  ['ai-reservations', 'AI budget reservations'],
  ['metrics', 'Process observability'],
  ['realtime', 'Realtime diagnostics'],
  ['search-diagnostics', 'Search diagnostics'],
  ['plugins', 'Trusted plugin activation'],
  ['providers', 'Provider diagnostics'],
  ['capabilities', 'Runtime capabilities'],
  ['inbox', 'My notification inbox'],
  ['billing', 'Billing quota'],
  ['usage', 'Metered usage'],
  ['quotas', 'Usage quotas'],
  ['entitlements', 'Feature entitlements'],
  ['plans', 'Plans'],
  ['invoices', 'Invoices'],
  ['billing-schedules', 'Renewal schedules'],
  ['billing-attempts', 'Payment attempts'],
  ['subscriptions', 'Subscriptions'],
  ['payments', 'Payments'],
  ['jobs', 'Durable jobs'],
  ['reports', 'Generated reports'],
  ['approvals', 'Workflow approvals'],
  ['approval-history', 'Approval history'],
  ['outbox', 'Outbox'],
  ['notifications', 'Delivery receipts'],
  ['audit', 'Audit history'],
  ['governance', 'Data governance'],
  ['retention-evidence', 'Retention evidence'],
  ['retention-requests', 'Retention approvals'],
] as const;
export type ConsoleReadOperation = (typeof consoleReadOperations)[number][0];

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
