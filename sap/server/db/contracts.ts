import type { ConfigInput, ConfigVersion, Environment, EventReceipt, EventScope, ProductEvent } from '../../shared/contracts.ts';

import type { IdentityRepository } from '../identity/repository.ts';
import type { SizaRepository } from '../modules/siza/workflows.ts';

export interface ConfigRepository {
  list(tenantId: string, environment?: Environment, projectId?:string): Promise<ConfigVersion[]>;
  history(tenantId: string, name: string, environment?: Environment, projectId?:string): Promise<ConfigVersion[]>;
  latest(tenantId: string, name: string, environment?: Environment, projectId?:string): Promise<ConfigVersion | null>;
  revision(tenantId:string,name:string,revision:number,environment?:Environment,projectId?:string):Promise<ConfigVersion|null>;
  create(tenantId: string, input: ConfigInput, expectedRevision?: number): Promise<ConfigVersion>;
}
export interface EventRepository {
  list(tenantId: string, scope: EventScope): Promise<ProductEvent[]>;
  record(tenantId: string, event: ProductEvent): Promise<EventReceipt>;
}
import type { Transaction } from './transaction.ts';

import type { LearningRepository } from '../modules/siza/learning.ts';

import type { VaultaRepository } from '../modules/siza/vaulta.ts';

import type { BusinessRepository } from '../modules/siza/business.ts';

import type { SizaScheduler } from '../modules/siza/scheduler.ts';
import type { SdkKeys } from '../modules/siza/sdk-keys.ts';
import type { PublishingRepository } from '../modules/siza/publishing.ts';
import type {LearningAdmin} from '../modules/siza/learning-admin.ts';
import type {SizaIntegrations} from '../modules/siza/integrations.ts';
import type {SupportRepository} from '../modules/siza/support.ts';
import type {PulseFlags} from '../modules/pulse/flags.ts';
import type {HarborProjects} from '../modules/harbor/projects.ts';
import type {PigeonTemplates} from '../modules/pigeon/templates.ts';
import type {KuberaProducts} from '../modules/kubera/products.ts';
import type {PulseAnalytics} from '../modules/pulse/analytics.ts';
import type {KuberaOrders} from '../modules/kubera/orders.ts';
import type {PodiumCatalog} from '../modules/podium/catalog.ts';
import type {PodiumProvisioning} from '../modules/podium/provisioning.ts';
import type {PodiumTemplateRegistry} from '../modules/podium/templates/registry.ts';
import type {PodiumDelivery} from '../modules/podium/delivery/repository.ts';
import type {PodiumGovernance} from '../modules/podium/governance/index.ts';
import type {HarborRepository} from '../modules/harbor/repository.ts';
import type {RealmDirectory} from '../modules/kingsman/realms.ts';
import type {NotificationDelivery} from '../modules/pigeon/delivery.ts';
import type {PulseOperations} from '../modules/pulse/operations.ts';
import type {Commerce} from '../modules/kubera/commerce.ts';
export interface Repositories {
 realmDirectory:RealmDirectory;
 notificationDelivery:NotificationDelivery;
 pulseOperations:PulseOperations;
 commerce:Commerce;
 harbor:HarborRepository;
 podiumGovernance:PodiumGovernance;
 podiumDelivery:PodiumDelivery;
 podiumTemplateRegistry:PodiumTemplateRegistry;
 podiumProvisioning:PodiumProvisioning;
 podiumCatalog:PodiumCatalog;
 pulseAnalytics:PulseAnalytics;
 kuberaOrders:KuberaOrders;
 harborProjects:HarborProjects;
 pigeonTemplates:PigeonTemplates;
 kuberaProducts:KuberaProducts;
  pulseFlags:PulseFlags;
  support:SupportRepository;
  integrations:SizaIntegrations;
  learningAdmin:LearningAdmin;
  publishing: PublishingRepository;
  sdkKeys: SdkKeys;
  scheduler: SizaScheduler;
  business: BusinessRepository;
  vaulta: VaultaRepository;
  learning: LearningRepository;
  transaction: Transaction;
  identity: IdentityRepository;
  siza: SizaRepository;
  configs: ConfigRepository;
  events: EventRepository;
  ping(): Promise<void>;
}
