import { consoleReadOperations } from '@saplings/catalog';

export const operationSections = consoleReadOperations;

export const operationGroups = [
  {
    label: 'Runtime and integrations',
    ids: [
      'health',
      'metrics',
      'realtime',
      'search-diagnostics',
      'providers',
      'capabilities',
      'plugins',
      'integration-inventory',
      'security-findings',
    ],
  },
  {
    label: 'AI',
    ids: ['ai', 'ai-reservations'],
  },
  {
    label: 'Commerce',
    ids: [
      'billing',
      'usage',
      'usage-summary',
      'quotas',
      'entitlements',
      'plans',
      'invoices',
      'billing-schedules',
      'billing-attempts',
      'subscriptions',
      'payments',
      'refunds',
      'coupons',
    ],
  },
  {
    label: 'Communication',
    ids: [
      'inbox',
      'outbox',
      'notifications',
      'notification-templates',
      'notification-deliveries',
      'webhook-receipts',
      'support-tickets',
    ],
  },
  {
    label: 'Workflows and reporting',
    ids: ['jobs', 'reports', 'approvals', 'approval-history'],
  },
  {
    label: 'Governance and audit',
    ids: [
      'audit',
      'governance',
      'retention-evidence',
      'retention-requests',
      'storage-inventory',
      'storage-usage',
    ],
  },
] as const;

export function operationLabel(id: string): string {
  return operationSections.find(([key]) => key === id)?.[1] ?? id;
}
