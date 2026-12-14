export type ModuleId = 'siza' | 'podium' | 'harbor' | 'kingsman' | 'pigeon' | 'pulse' | 'kubera';
export type ModuleStatus = 'planned' | 'partial' | 'implemented';

export interface ModuleDefinition {
  id: ModuleId;
  name: string;
  status: ModuleStatus;
  scope: string;
}

export const modules: readonly ModuleDefinition[] = Object.freeze([
  { id: 'siza', name: 'Siza', status: 'partial', scope: 'Configuration and business applications' },
  { id: 'podium', name: 'Podium', status: 'partial', scope: 'Developer portal, delivery and provisioning' },
  { id: 'harbor', name: 'Harbor', status: 'partial', scope: 'API gateway and administration' },
  { id: 'kingsman', name: 'Kingsman', status: 'partial', scope: 'Identity, policy and access management' },
  { id: 'pigeon', name: 'Pigeon', status: 'partial', scope: 'Notifications, templates and delivery' },
  { id: 'pulse', name: 'Pulse', status: 'partial', scope: 'Product events, analytics and experimentation' },
  { id: 'kubera', name: 'Kubera', status: 'partial', scope: 'Billing, payments and jobs' },
]);

export const modulePath = (id: ModuleId): string => '/' + id;
