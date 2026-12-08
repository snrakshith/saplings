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
  projectEnvironments?: Record<string, readonly string[]>;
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
  revision: number;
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

/** Project-owned software catalog release; publication is not deployment. */
export interface ConsoleSoftwareRelease {
  id: string;
  projectId: string;
  name: string;
  version: string;
  owner: string;
  profile: string;
  digest: string;
  fileCount: number;
  revision: number;
  status: 'draft' | 'published' | 'archived';
  createdBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface ConsoleSoftwareReleaseEvent {
  revision: number;
  action: 'create' | 'publish' | 'archive';
  actor: string;
  at: string;
}

/** Shared form definitions for the tenant onboarding checklist. */
type FieldBase = { key: string; label: string; hint?: string };
export type SetupField = FieldBase &
  (
    | { type: 'key' | 'text' | 'url' | 'env'; initial: string }
    | { type: 'number'; initial: number; min: number; max: number }
    | { type: 'choice'; initial: string; options: readonly string[] }
    | { type: 'boolean'; initial: boolean }
  );
export type SetupValue = string | number | boolean;
export type SetupValues = Record<string, SetupValue>;

export const onboardingFields = {
  flags: [
    { key: 'flag', label: 'Flag key', type: 'key', initial: 'new-checkout' },
    { key: 'enabled', label: 'Enable flag', type: 'boolean', initial: true },
    {
      key: 'rollout',
      label: 'Rollout percentage',
      type: 'number',
      initial: 100,
      min: 0,
      max: 100,
    },
    { key: 'subject', label: 'Test subject', type: 'key', initial: 'staging-user' },
  ],
  analytics: [
    { key: 'event', label: 'Event name', type: 'key', initial: 'onboarding.completed' },
    { key: 'subject', label: 'Test subject', type: 'key', initial: 'staging-user' },
  ],
  storage: [
    {
      key: 'provider',
      label: 'Storage backend',
      type: 'choice',
      initial: 'memory',
      options: ['memory', 'custom'],
    },
    { key: 'object', label: 'Test object key', type: 'key', initial: 'onboarding-test.txt' },
  ],
  workspace: [
    { key: 'workspace', label: 'Workspace name', type: 'text', initial: '' },
    { key: 'project', label: 'Project name', type: 'text', initial: '' },
  ],
  payments: [
    {
      key: 'provider',
      label: 'Payment provider',
      type: 'choice',
      initial: 'stripe',
      options: ['stripe', 'cashfree', 'razorpay', 'custom'],
    },
    { key: 'endpoint', label: 'HTTPS payment callback', type: 'url', initial: '' },
    {
      key: 'secretRef',
      label: 'Provider secret environment variable',
      type: 'env',
      initial: 'PAYMENT_PROVIDER_SECRET',
    },
  ],
  billing: [
    { key: 'plan', label: 'Plan name', type: 'text', initial: 'Starter' },
    {
      key: 'currency',
      label: 'Currency',
      type: 'choice',
      initial: 'USD',
      options: ['USD', 'EUR', 'GBP', 'INR'],
    },
    {
      key: 'price',
      label: 'Price in minor units',
      type: 'number',
      initial: 1000,
      min: 0,
      max: 1000000000,
    },
    { key: 'feature', label: 'Included feature key', type: 'key', initial: 'reports' },
    { key: 'metric', label: 'Usage metric', type: 'key', initial: 'reports.created' },
    {
      key: 'quota',
      label: 'Monthly limit',
      type: 'number',
      initial: 100,
      min: 0,
      max: 1000000000,
    },
  ],
  notifications: [
    {
      key: 'channel',
      label: 'Notification channel',
      type: 'choice',
      initial: 'email',
      options: ['email', 'sms', 'push', 'inapp'],
    },
    {
      key: 'endpoint',
      label: 'HTTPS webhook endpoint',
      type: 'url',
      initial: '',
      hint: 'Use the endpoint owned by your staging application.',
    },
    {
      key: 'secretRef',
      label: 'Signing secret environment variable',
      type: 'env',
      initial: 'WEBHOOK_SIGNING_SECRET',
    },
  ],
  workflows: [
    { key: 'job', label: 'Job type', type: 'key', initial: 'reports.generate' },
    { key: 'attempts', label: 'Maximum attempts', type: 'number', initial: 3, min: 1, max: 20 },
  ],
  audit: [
    {
      key: 'limit',
      label: 'Maximum events to review',
      type: 'number',
      initial: 50,
      min: 1,
      max: 500,
    },
  ],
  governance: [
    { key: 'collection', label: 'Collection', type: 'key', initial: 'reports' },
    { key: 'days', label: 'Retention in days', type: 'number', initial: 90, min: 1, max: 3650 },
  ],
  operations: [
    {
      key: 'operation',
      label: 'Registered operation kind',
      type: 'key',
      initial: 'deploy.staging',
    },
    {
      key: 'target',
      label: 'Staging target identifier',
      type: 'key',
      initial: 'onboarding-sandbox',
    },
    { key: 'key', label: 'Request idempotency key', type: 'key', initial: 'onboarding-check' },
  ],
} satisfies Record<string, readonly SetupField[]>;
export type OnboardingDomain = keyof typeof onboardingFields;

function validValue(field: SetupField, value: unknown): value is SetupValue {
  if (field.type === 'number') {
    return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= field.min &&
      value <= field.max
    );
  }
  if (field.type === 'boolean') return typeof value === 'boolean';
  if (typeof value !== 'string' || value.length === 0 || value.length > 500) return false;
  switch (field.type) {
    case 'choice':
      return field.options.includes(value);
    case 'key':
      return /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(value);
    case 'env':
      return /^[A-Z][A-Z0-9_]{0,99}$/.test(value);
    case 'text':
      return value.trim() === value && value.length <= 100 && !/[\u0000-\u001f\u007f]/.test(value);
    case 'url': {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return false;
      }
      return (
        url?.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search
      );
    }
  }
}

export function validateOnboardingValues(id: OnboardingDomain, input: unknown): SetupValues {
  if (
    !Object.hasOwn(onboardingFields, id) ||
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input)
  )
    throw new Error('Invalid setup domain or values.');
  const values = input as Record<string, unknown>;
  const fields: readonly SetupField[] = onboardingFields[id];
  if (Object.keys(values).length !== fields.length)
    throw new Error('Provide the setup fields listed in the console.');
  return Object.fromEntries(
    fields.map((field) => {
      const value = values[field.key];
      if (!Object.hasOwn(values, field.key) || !validValue(field, value))
        throw new Error('Check the value for ' + field.label + '.');
      return [field.key, value];
    }),
  );
}
export type OnboardingEvidence = {
  revision: number;
  observedAt: number;
  stage: 'Draft saved' | 'Configured' | 'Verified' | 'Operational';
  detail: string;
  drift: boolean | null;
  flagVersion?: string | null;
};
