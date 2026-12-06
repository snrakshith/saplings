import { trackRequest } from '../hosting-security.js';
import { Router, json } from 'express';
import type { CustomerSession } from '../../contracts.js';
import { InputError, object } from '../input.js';
import { requestOrigin } from '../hosting-security.js';
import type { CustomerService } from '../customer-service.js';

/** Host verifies customer token audience, tenant membership, permission and revocation. */
export type CustomerAuthenticator = (token: string) => Promise<CustomerSession | undefined>;

export function customerRoutes(
  authenticate?: CustomerAuthenticator,
  service?: CustomerService,
): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  async function identity(req: import('express').Request) {
    if (!authenticate) throw new InputError('Customer authentication is not configured.', 503);
    const header = req.get('authorization');
    if (!header?.startsWith('Bearer ') || header.length > 8192)
      throw new InputError('Customer authentication required.', 401);
    const session = await authenticate(header.slice(7)).catch(() => undefined);
    if (
      !session ||
      typeof session.actorId !== 'string' ||
      !session.actorId.trim() ||
      session.actorId.length > 200 ||
      typeof session.tenantId !== 'string' ||
      !session.tenantId.trim() ||
      session.tenantId.length > 200 ||
      session.tenantId.startsWith('__sapling_')
    )
      throw new InputError('Customer authentication required.', 401);
    return { actorId: session.actorId, tenantId: session.tenantId };
  }
  function operations() {
    if (!service) throw new InputError('Customer self-service is not configured.', 503);
    return service;
  }
  function key(req: import('express').Request) {
    if (!req.is('application/json')) throw new InputError('Send JSON.', 415);
    const value = req.get('idempotency-key');
    if (!value || !/^[A-Za-z0-9_-]{16,128}$/.test(value))
      throw new InputError('Valid idempotency key required.');
    if (req.get('origin') && req.get('origin') !== requestOrigin(req))
      throw new InputError('Cross-origin mutation denied.', 403);
    return value;
  }
  router.get('/session', async (req, res) => trackRequest(req, async () => {
    res.json(await identity(req));
  }));
  router.get('/overview', async (req, res) => trackRequest(req, async () => {
    const ctx = await identity(req);
    const { after } = req.query;
    if (after !== undefined && (typeof after !== 'string' || !/^[a-f0-9-]{36}$/.test(after)))
      throw new InputError('Invalid request cursor.');
    res.json(operations().overview(ctx, after));
  }));
  router.get('/audit', async (req, res) => trackRequest(req, async () => {
    const ctx = await identity(req);
    const { after } = req.query;
    if (after !== undefined && (typeof after !== 'string' || !/^[1-9][0-9]{0,15}$/.test(after) ||
      !Number.isSafeInteger(Number(after)))) throw new InputError('Invalid audit cursor.');
    res.json(operations().auditHistory(ctx, after === undefined ? undefined : Number(after)));
  }));
  router.use(json({ limit: '16kb', inflate: false }));
  router.post('/preferences', async (req, res) => trackRequest(req, async () => {
    const ctx = await identity(req);
    const operation = key(req);
    const input = object(req.body);
    const { name, revision } = input;
    if (
      Object.keys(input).length !== 2 ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 100 ||
      typeof revision !== 'number' ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    )
      throw new InputError('Invalid organization preferences.');
    res.json(operations().savePreferences(ctx, operation, name.trim(), revision));
  }));
  router.post('/requests', async (req, res) => trackRequest(req, async () => {
    const ctx = await identity(req);
    const operation = key(req);
    const input = object(req.body);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.subject !== 'string' ||
      !input.subject.trim() ||
      input.subject.length > 200
    )
      throw new InputError('Invalid support request.');
    res.status(201).json(operations().createRequest(ctx, operation, input.subject.trim()));
  }));
  router.post('/requests/withdraw', async (req, res) => trackRequest(req, async () => {
    const ctx = await identity(req);
    const operation = key(req);
    const input = object(req.body);
    if (
      Object.keys(input).length !== 1 ||
      typeof input.id !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(input.id)
    )
      throw new InputError('Invalid request ID.');
    res.json(operations().withdrawRequest(ctx, operation, input.id));
  }));
  router.use((_req, res) => {
    res.status(404).json({ error: 'Customer endpoint not found.' });
  });
  return router;
}
