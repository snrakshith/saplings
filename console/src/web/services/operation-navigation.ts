import { consoleReadOperations } from '@saplings/types/console';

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
      'quotas',
      'entitlements',
      'plans',
      'invoices',
      'billing-schedules',
      'billing-attempts',
      'subscriptions',
      'payments',
    ],
  },
  {
    label: 'Communication',
    ids: ['inbox', 'outbox', 'notifications'],
  },
  {
    label: 'Workflows and reporting',
    ids: ['jobs', 'reports', 'approvals', 'approval-history'],
  },
  {
    label: 'Governance and audit',
    ids: ['audit', 'governance', 'retention-evidence', 'retention-requests'],
  },
] as const;

export function operationLabel(id: string): string {
  return operationSections.find(([key]) => key === id)?.[1] ?? id;
}
