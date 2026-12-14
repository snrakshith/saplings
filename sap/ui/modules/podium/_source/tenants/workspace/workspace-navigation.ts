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

/** One navigation catalog, shared by workspace and global sidebar. */
export function searchTenantTools(query:string,active?:TenantTab){
 const term=query.trim().toLowerCase();
 return tenantToolGroups.map(group=>({label:group.label,tools:(group.tools as readonly TenantTab[]).filter(tool=>!term||group.label.toLowerCase().includes(term)||tool.toLowerCase().includes(term)||tool===active)})).filter(group=>group.tools.length);
}
