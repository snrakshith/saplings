import {
  IdentityPlatform,
  MemoryIdentityStore,
  createIdentityHttpHandler,
  startOrganizationInvitationWorker,
  platformRealmStore,
  type IdentityDependencies,
  type IdentityStore,
  type RealmConfig,
} from '@saplings/sdk/kingsman';
import { InMemoryStore } from '@saplings/sdk';
import { createResendOrganizationInvitationDelivery } from '@saplings/adapters/notifications/resend';

/**
 * Composition root for a separately hosted platform realm. Reuse the existing
 * PostgreSQL DrizzleStore (dedicated platform database/runtime role), Resend
 * adapter and Kingsman worker. Never attach the customer application store.
 * The deployment host owns HTTP/TLS, browser authentication, abuse control,
 * secret loading, pool close and independent email proof.
 */
export async function createPlatformIdentityHost(input: {
  config: RealmConfig;
  store: IdentityStore & { health(): Promise<void> };
  dependencies: Omit<IdentityDependencies, 'store' | 'organizationInvitationDelivery'>;
  email: Omit<Parameters<typeof createResendOrganizationInvitationDelivery>[0], 'realm'>;
  intervalMs?: number;
  onDeliveryFailure?: () => void;
}) {
  if (
    input.config.metadata.environment !== 'production' ||
    input.config.spec.registration?.enabled !== false ||
    !input.config.spec.organizations?.enabled ||
    !input.config.spec.organizations.invitations?.enabled ||
    !input.dependencies.verifyInvitedEmail ||
    !input.dependencies.authenticateBrowser
  )
    throw Error('Dedicated platform identity host policy required');
  if (input.store instanceof MemoryIdentityStore || input.store instanceof InMemoryStore)
    throw Error('Persistent platform realm store required');
  await input.store.health();
  const delivery = createResendOrganizationInvitationDelivery({
    ...input.email,
    realm: input.config.metadata.name,
  });
  const platform = new IdentityPlatform(input.config, {
    ...input.dependencies,
    store: platformRealmStore(input.store, input.config.metadata.name),
    organizationInvitationDelivery: delivery,
  });
  const handler = createIdentityHttpHandler(platform);
  const worker = startOrganizationInvitationWorker(
    () => platform.flushOrganizationInvitationDelivery(),
    { intervalMs: input.intervalMs, onFailure: input.onDeliveryFailure },
  );
  return { platform, handler, stop: () => worker.stop() };
}
