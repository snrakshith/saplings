import type { ConfigInput, ConfigVersion, EventReceipt, EventScope, ProductEvent } from '../../shared/contracts.ts';

import type { IdentityRepository } from '../identity/repository.ts';
import type { SizaRepository } from '../modules/siza/workflows.ts';

export interface ConfigRepository {
  list(tenantId: string): Promise<ConfigVersion[]>;
  latest(tenantId: string, name: string): Promise<ConfigVersion | null>;
  create(tenantId: string, input: ConfigInput): Promise<ConfigVersion>;
}
export interface EventRepository {
  list(tenantId: string, scope: EventScope): Promise<ProductEvent[]>;
  record(tenantId: string, event: ProductEvent): Promise<EventReceipt>;
}
import type { Transaction } from './transaction.ts';

import type { LearningRepository } from '../modules/siza/learning.ts';

export interface Repositories {
  learning: LearningRepository;
  transaction: Transaction;
  identity: IdentityRepository;
  siza: SizaRepository;
  configs: ConfigRepository;
  events: EventRepository;
  ping(): Promise<void>;
}
