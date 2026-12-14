import { MongoClient } from 'mongodb';
import type { Db } from 'mongodb';
import type { Repositories } from './contracts.ts';
import { MongoConfigRepository } from '../modules/siza/repository.ts';
import { MongoEventRepository } from '../modules/pulse/repository.ts';

import { MongoIdentityRepository } from '../identity/repository.ts';
import { MongoSizaRepository } from '../modules/siza/workflows.ts';

import { transactionRunner } from './transaction.ts';

import { LearningRepository } from '../modules/siza/learning.ts';

import { VaultaRepository } from '../modules/siza/vaulta.ts';

import { BusinessRepository } from '../modules/siza/business.ts';

import { SizaScheduler } from '../modules/siza/scheduler.ts';
import {SdkKeys} from '../modules/siza/sdk-keys.ts';
import {PublishingRepository} from '../modules/siza/publishing.ts';
import {LearningAdmin} from '../modules/siza/learning-admin.ts';
import {SizaIntegrations} from '../modules/siza/integrations.ts';
import {SupportRepository} from '../modules/siza/support.ts';
import {PulseFlags} from '../modules/pulse/flags.ts';
import {HarborRepository} from '../modules/harbor/repository.ts';
import {HarborProjects} from '../modules/harbor/projects.ts';
import {PigeonTemplates} from '../modules/pigeon/templates.ts';
import {KuberaProducts} from '../modules/kubera/products.ts';
import {PulseAnalytics} from '../modules/pulse/analytics.ts';
import {KuberaOrders} from '../modules/kubera/orders.ts';
import {PodiumGovernance} from '../modules/podium/governance/index.ts';
import {PodiumDelivery} from '../modules/podium/delivery/repository.ts';
import {PodiumTemplateRegistry} from '../modules/podium/templates/registry.ts';
import {PodiumProvisioning} from '../modules/podium/provisioning.ts';
import {PodiumCatalog} from '../modules/podium/catalog.ts';
import {RealmDirectory} from '../modules/kingsman/realms.ts';
import {NotificationDelivery} from '../modules/pigeon/delivery.ts';
import {PulseOperations} from '../modules/pulse/operations.ts';
import {Commerce} from '../modules/kubera/commerce.ts';
export async function createRepositories(db: Db): Promise<Repositories & { identity: MongoIdentityRepository }> {
  const realmDirectory=new RealmDirectory(db),notificationDelivery=new NotificationDelivery(db),pulseOperations=new PulseOperations(db),commerce=new Commerce(db);
  const support=new SupportRepository(db);
 const podiumGovernance=new PodiumGovernance(db),podiumDelivery=new PodiumDelivery(db),podiumCatalog=new PodiumCatalog(db),podiumProvisioning=new PodiumProvisioning(db),podiumTemplateRegistry=new PodiumTemplateRegistry(db);
  const pulseAnalytics=new PulseAnalytics(db),kuberaOrders=new KuberaOrders(db);
 const harbor=new HarborRepository(db),harborProjects=new HarborProjects(db),pigeonTemplates=new PigeonTemplates(db),kuberaProducts=new KuberaProducts(db);
  const pulseFlags=new PulseFlags(db);
  const integrations=new SizaIntegrations(db);
  const learningAdmin=new LearningAdmin(db);
  const publishing=new PublishingRepository(db);
  const sdkKeys=new SdkKeys(db);
  const scheduler = new SizaScheduler(db);
  const configs = new MongoConfigRepository(db);
  const events = new MongoEventRepository(db);
  const identity = new MongoIdentityRepository(db);
  const siza = new MongoSizaRepository(db);
  const learning = new LearningRepository(db);
  const vaulta = new VaultaRepository(db);
  const business = new BusinessRepository(db);
  await Promise.all([realmDirectory.initialize(),notificationDelivery.initialize(),pulseOperations.initialize(),commerce.initialize(),configs.initialize(), events.initialize(), identity.initialize(), siza.initialize(), learning.initialize(), vaulta.initialize(), business.initialize(), scheduler.initialize(),sdkKeys.initialize(),publishing.initialize(),learningAdmin.initialize(),integrations.initialize(),support.initialize(),pulseFlags.initialize(),harbor.initialize(),harborProjects.initialize(),pigeonTemplates.initialize(),kuberaProducts.initialize(),kuberaOrders.initialize(),pulseAnalytics.initialize(),podiumGovernance.initialize(),podiumDelivery.initialize(),podiumCatalog.initialize(),podiumProvisioning.initialize(),podiumTemplateRegistry.initialize()]);
  return { realmDirectory,notificationDelivery,pulseOperations,commerce,harbor,podiumGovernance,podiumDelivery,podiumTemplateRegistry,podiumProvisioning,podiumCatalog,pulseAnalytics,kuberaOrders,harborProjects,pigeonTemplates,kuberaProducts,pulseFlags,support,integrations,learningAdmin,publishing,sdkKeys,scheduler, transaction: transactionRunner(db), business, vaulta, learning, identity, siza, configs, events, async ping() { await db.command({ ping: 1 }); } };
}
export async function connectMongo(uri: string, database: string) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 20 });
  try {
    await client.connect();
    return { client, repositories: await createRepositories(client.db(database)) };
  } catch (error) {
    await client.close();
    throw error;
  }
}
