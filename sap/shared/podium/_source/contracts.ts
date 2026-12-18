import type { TenantSummary } from '@saplings/types/console';
export type {
  Project,
  TenantSummary,
  ProjectSummary,
  ConsoleRole,
  ConsoleSession,
  ConsoleAuditEvent,
  CustomerSession,
} from '@saplings/types/console';

import type { GatewayConfig } from '@saplings/sdk/harbor';
import type { RealmConfig } from '@saplings/sdk/kingsman';

export interface ConfigPair {
  kingsman: RealmConfig;
  harbor: GatewayConfig;
}

export interface Tenant extends TenantSummary, ConfigPair {
  revision: number;
}

export interface EnvironmentPlatformDraft {
  revision: number;
  config: ConfigPair;
}
