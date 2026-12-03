import { Router } from 'express';
import type { CustomerSession } from '../../contracts.js';
import { InputError } from '../input.js';

/** Host verifies customer token audience, tenant membership, permission and revocation. */
export type CustomerAuthenticator = (token: string) => Promise<CustomerSession | undefined>;

export function customerRoutes(authenticate?: CustomerAuthenticator) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/session', async (req, res) => {
    if (!authenticate) throw new InputError('Customer authentication is not configured.', 503);
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ') || header.length > 8192)
      throw new InputError('Customer authentication required.', 401);
    const session = await authenticate(header.slice(7)).catch(() => undefined);
    if (
      !session ||
      typeof session.actorId !== 'string' ||
      !session.actorId.trim() ||
      typeof session.tenantId !== 'string' ||
      !session.tenantId.trim() ||
      session.tenantId.startsWith('__sapling_')
    )
      throw new InputError('Customer authentication required.', 401);
    // Explicit projection: never forward operator grants, provider metadata or tokens.
    res.json({ actorId: session.actorId, tenantId: session.tenantId });
  });
  router.use((_req, res) => {
    res.status(404).json({ error: 'Customer endpoint not found.' });
  });
  return router;
}
