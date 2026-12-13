import type { ConfigInput, ConfigVersion, EventReceipt, EventScope, ProductEvent } from '../../shared/contracts.ts';

export interface ConfigRepository {
  list(): Promise<ConfigVersion[]>;
  latest(name: string): Promise<ConfigVersion | null>;
  create(input: ConfigInput): Promise<ConfigVersion>;
}
export interface EventRepository {
  list(scope: EventScope): Promise<ProductEvent[]>;
  record(event: ProductEvent): Promise<EventReceipt>;
}
export interface Repositories {
  configs: ConfigRepository;
  events: EventRepository;
  ping(): Promise<void>;
}
