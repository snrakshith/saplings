import { enterpriseAuthenticator } from './enterprise-auth.js';
import type { CustomerAuthenticator } from '../routes/customer.js';

type Settings = {
  endpoint: string;
  issuer: string;
  audience: string;
  clientId: string;
  clientSecret: string;
  grants: { subject: string; id: string; tenantId: string }[];
};

/** Fixed provider audience and host-selected customer-admin memberships. */
export function customerAuthenticator(
  settings: Settings,
  send: typeof fetch = fetch,
): CustomerAuthenticator {
  if (!Array.isArray(settings.grants) || settings.grants.length < 1)
    throw Error('Explicit customer administrator grants required');
  const tenants = new Map(settings.grants.map((grant) => ['sso:' + grant.id, grant.tenantId]));
  const authenticate = enterpriseAuthenticator(
    {
      ...settings,
      grants: settings.grants.map(({ subject, id, tenantId }) => ({
        subject,
        id,
        role: 'viewer',
        projects: [tenantId],
      })),
    },
    send,
  );
  return async (token) => {
    const grant = await authenticate('Bearer ' + token);
    if (!grant) return undefined;
    const tenantId = tenants.get(grant.id);
    if (!tenantId) return undefined;
    return { actorId: grant.id, tenantId };
  };
}
