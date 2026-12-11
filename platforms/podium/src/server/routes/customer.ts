import { trackRequest } from '../hosting-security.js';
import { Router, json } from 'express';
import type { CustomerSession } from '../../contracts.js';
import { InputError, object } from '../input.js';
import { requestOrigin } from '../hosting-security.js';
import type { CustomerService } from '../customers/customer-service.js';
import { CustomerRuntime, type CustomerRuntimeResolver } from '../customers/customer-runtime.js';
import type { CustomerAccountProvider, AccountSection } from '../customers/customer-accounts.js';

/** Host verifies customer token audience, tenant membership, permission and revocation. */
export type CustomerAuthenticator = (token: string) => Promise<CustomerSession | undefined>;

export function customerRoutes(
  authenticate?: CustomerAuthenticator,
  service?: CustomerService,
  resolveRuntime?: CustomerRuntimeResolver,
  accounts?: CustomerAccountProvider,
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
  router.get('/session', async (req, res) =>
    trackRequest(req, async () => {
      res.json(await identity(req));
    }),
  );
  router.get('/overview', async (req, res) =>
    trackRequest(req, async () => {
      const ctx = await identity(req);
      const { after } = req.query;
      if (after !== undefined && (typeof after !== 'string' || !/^[a-f0-9-]{36}$/.test(after)))
        throw new InputError('Invalid request cursor.');
      res.json(operations().overview(ctx, after));
    }),
  );
  router.get('/audit', async (req, res) =>
    trackRequest(req, async () => {
      const ctx = await identity(req);
      const { after } = req.query;
      if (
        after !== undefined &&
        (typeof after !== 'string' ||
          !/^[1-9][0-9]{0,15}$/.test(after) ||
          !Number.isSafeInteger(Number(after)))
      )
        throw new InputError('Invalid audit cursor.');
      res.json(operations().auditHistory(ctx, after === undefined ? undefined : Number(after)));
    }),
  );
  function accountProvider() {
    if (!accounts)
      throw new InputError('Customer application account provider is not configured.', 503);
    return accounts;
  }
  function accountId(value: unknown) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,128}$/.test(value))
      throw new InputError('Invalid customer resource ID.');
    return value;
  }
  function pageCursor(value: unknown) {
    if (value !== undefined && (typeof value !== 'string' || !value || value.length > 512))
      throw new InputError('Invalid page cursor.');
    return value as string | undefined;
  }
  for (const section of ['team', 'billing', 'tickets'] as AccountSection[]) {
    router.get('/' + section, async (req, res) =>
      trackRequest(req, async () => {
        const ctx = await identity(req);
        if (Object.keys(req.query).some((k) => k !== 'after'))
          throw new InputError('Unexpected customer scope or query.');
        res.json(await accountProvider().list(ctx, section, pageCursor(req.query.after)));
      }),
    );
  }
  router.get('/ticket', async (req, res) =>
    trackRequest(req, async () => {
      const ctx = await identity(req);
      if (Object.keys(req.query).some((k) => !['id', 'after'].includes(k)))
        throw new InputError('Unexpected customer ticket query.');
      res.json(
        await accountProvider().ticket(ctx, accountId(req.query.id), pageCursor(req.query.after)),
      );
    }),
  );
  router.use(json({ limit: '16kb', inflate: false }));
  async function runtime(req: import('express').Request) {
    const session = await identity(req);
    if (!resolveRuntime)
      throw new InputError('Customer application runtime is not configured.', 503);
    const binding = await resolveRuntime(session, req.get('authorization')!.slice(7));
    if (
      !binding ||
      binding.context.tenantId !== session.tenantId ||
      !binding.context.actorId ||
      binding.context.impersonatorId
    )
      throw new InputError('Customer application identity denied.', 403);
    return new CustomerRuntime(binding.sdk, binding.context, binding.membershipEffects);
  }
  async function runtimeResponse(work: () => Promise<unknown>) {
    try {
      return await work();
    } catch (error) {
      if (error instanceof InputError) throw error;
      if (
        error instanceof Error &&
        'statusCode' in error &&
        typeof error.statusCode === 'number' &&
        [400, 403, 404, 409, 413, 429, 503].includes(error.statusCode)
      )
        throw new InputError(
          error.statusCode === 503
            ? 'Customer runtime unavailable.'
            : 'Customer operation denied or changed.',
          error.statusCode,
        );
      throw error;
    }
  }
  router.get('/runtime/:view', async (req, res) =>
    trackRequest(req, async () => {
      const { after } = req.query;
      if (after !== undefined && (typeof after !== 'string' || after.length > 64))
        throw new InputError('Invalid cursor.');
      res.json(
        await runtimeResponse(async () => (await runtime(req)).list(req.params.view, after)),
      );
    }),
  );
  router.post('/runtime/:action', async (req, res) =>
    trackRequest(req, async () => {
      const operation = key(req);
      const input = object(req.body);
      res.json(
        await runtimeResponse(async () =>
          (await runtime(req)).action(req.params.action, input, operation),
        ),
      );
    }),
  );
  for (const section of ['team', 'billing'] as const) {
    router.post('/' + section + '/review', async (req, res) =>
      trackRequest(req, async () => {
        const ctx = await identity(req),
          operation = key(req),
          input = object(req.body);
        if (Object.keys(input).length !== 1)
          throw new InputError('Invalid customer review request.');
        const subject = await accountProvider().reviewTarget(ctx, section, accountId(input.id));
        res.status(201).json(operations().createRequest(ctx, operation, subject));
      }),
    );
  }
  router.post('/ticket/comment', async (req, res) =>
    trackRequest(req, async () => {
      const ctx = await identity(req),
        operation = key(req),
        input = object(req.body);
      if (
        Object.keys(input).length !== 2 ||
        typeof input.body !== 'string' ||
        !input.body.trim() ||
        input.body.length > 2000
      )
        throw new InputError('Invalid customer-visible comment.');
      res
        .status(201)
        .json(await accountProvider().comment(ctx, accountId(input.id), input.body, operation));
    }),
  );
  router.post('/preferences', async (req, res) =>
    trackRequest(req, async () => {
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
    }),
  );
  router.post('/requests', async (req, res) =>
    trackRequest(req, async () => {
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
    }),
  );
  router.post('/requests/withdraw', async (req, res) =>
    trackRequest(req, async () => {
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
    }),
  );
  router.use((_req, res) => {
    res.status(404).json({ error: 'Customer endpoint not found.' });
  });
  return router;
}
