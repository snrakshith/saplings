/** Shared tenant destinations. Navigation is not an authorization grant. */
export const tenantToolGroups = [
  { label: 'Application setup', tools: ['Overview', 'Onboarding'] },
  {
    label: 'Platform configuration',
    tools: ['Kingsman', 'Harbor', 'Configuration', 'Environment platform', 'Adapters'],
  },
  { label: 'Delivery and data', tools: ['Flow', 'Altair'] },
  { label: 'Application runtime', tools: ['Remote Config', 'Miner', 'Operations', 'Export'] },
] as const;

export type TenantTab = (typeof tenantToolGroups)[number]['tools'][number];
export const tenantTabs: TenantTab[] = tenantToolGroups.flatMap<TenantTab>((group) => [
  ...group.tools,
]);
