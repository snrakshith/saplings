export const operationSections = [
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
