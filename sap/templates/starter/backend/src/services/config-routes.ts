import { ConfigError, type Actor, type Scope } from '@saplings/uikit/remote-config';
import { Router, type Request, type RequestHandler } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import type { RateState } from '@saplings/security';
import { serviceRateLimit } from './service-rate-limit.js';

import { body, type createServiceAuth, RequestError } from './auth.js';
import type { Services } from './runtime.js';
import {
  issueRuntimeTicket,
  verifyRuntimeTicket,
  runtimeTicketConfig,
} from './config-runtime-ticket.js';

export function configRoutes(
  services: Services,
  auth: ReturnType<typeof createServiceAuth>,
  scope: Scope,
  publicTenantId: string,
  runtimeKeys = runtimeTicketConfig(process.env),
  rateState?: RateState,
): Router {
  const router = Router();
  // Local burst protection precedes the authoritative distributed per-operation limit.
  const runtimeBurstLimiter = new RateLimiterMemory({ points: 120, duration: 60 });
  const runtimeBurstLimit: RequestHandler = async (req, res, next) => {
    if (!req.ip) throw new RequestError('Request address unavailable.', 503);
    try {
      await runtimeBurstLimiter.consume(req.ip);
    } catch {
      res.set('Retry-After', '60');
      throw new RequestError('Too many requests. Try again shortly.', 429);
    }
    next();
  };
  async function actor(req: Request, key: string): Promise<Actor> {
    const principal = await auth.identity(req, true);
    if (!principal || principal.tenantId !== scope.tenantId)
      throw new RequestError('Tenant access denied.', 403);
    const publicDocument =
      Object.hasOwn(services.definitions, key) &&
      services.definitions[key as keyof typeof services.definitions].audience === 'public';
    if (publicDocument && !principal.permissions.includes('config:public'))
      throw new RequestError('Project-level access required.', 403);
    return {
      ...scope,
      tenantId: publicDocument ? publicTenantId : scope.tenantId,
      actorId: principal.userId,
      permissions: principal.permissions,
    };
  }
  router.get('/api/config/:key', async (req, res) => {
    const principal = await auth.identity(req, true);
    if (principal?.tenantId !== scope.tenantId)
      throw new RequestError('Tenant access denied.', 403);
    res.set('Cache-Control', 'private, no-cache');
    const result = await services.config.read(
      scope,
      req.params.key,
      'signed-in',
      principal && auth.visitor(req) ? 'u:' + principal.userId : undefined,
    );
    if (!result) {
      res.sendStatus(404);
      return;
    }
    res.set('ETag', result.etag);
    if (req.get('if-none-match') === result.etag) {
      res.status(304).end();
      return;
    }
    res.json({ value: result.value, revision: result.revision });
  });
  router.get('/api/public/config/:key', async (req, res) => {
    res.set('Cache-Control', 'public, no-cache');
    const result = await services.config.read(
      { ...scope, tenantId: publicTenantId },
      req.params.key,
      'public',
    );
    if (!result) {
      res.sendStatus(404);
      return;
    }
    res.set('ETag', result.etag);
    if (req.get('if-none-match') === result.etag) {
      res.status(304).end();
      return;
    }
    res.json({ value: result.value, revision: result.revision });
  });
  router.get('/api/services/config', async (req, res) => {
    const principal = await auth.identity(req, true);
    if (!principal?.permissions.includes('config:read') || principal.tenantId !== scope.tenantId)
      throw new RequestError('Config permission denied.', 403);
    const documents = Object.entries(services.definitions)
      .filter(
        ([, value]) =>
          value.audience === 'signed-in' || principal.permissions.includes('config:public'),
      )
      .map(([key, value]) => ({ key, audience: value.audience }));
    res.json({ documents });
  });
  router.get('/api/services/config/:key', async (req, res) => {
    const { key } = req.params;
    const cursor = req.query.before;
    const principal = await actor(req, key);
    const history = await services.config.history(
      principal,
      key,
      cursor === undefined ? undefined : Number(cursor),
    );
    res.json({
      ...history,
      release: await services.config.releaseStatus(principal, key),
      descriptor: services.config.describe(principal, key),
      timeline: await services.config.timeline(principal, key),
    });
  });
  router.post(
    '/api/services/config/:key/runtime-source',
    runtimeBurstLimit,
    serviceRateLimit(rateState, scope, 'config-runtime-source', 60),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      if (!runtimeKeys) throw new ConfigError('Cross-runtime config not configured.', 503);
      if (!req.get('authorization'))
        throw new RequestError('Application operator token required.', 401);
      const key = req.params.key;
      if (typeof key !== 'string') throw new RequestError('Invalid config key.');
      const principal = await actor(req, key),
        value = body(req);
      if (
        Object.keys(value).some(
          (k) =>
            ![
              'target',
              'operation',
              'requestId',
              'expectedSource',
              'expectedDigest',
              'expectedTarget',
              'expectedPublished',
            ].includes(k),
        ) ||
        !['development', 'staging', 'production'].includes(String(value.target)) ||
        value.target === scope.environment ||
        !['compare', 'promote'].includes(String(value.operation)) ||
        typeof value.requestId !== 'string' ||
        (value.expectedSource !== null &&
          (!Number.isSafeInteger(value.expectedSource) || Number(value.expectedSource) < 1)) ||
        !Number.isSafeInteger(value.expectedTarget) ||
        Number(value.expectedTarget) < 0 ||
        (value.expectedPublished !== null &&
          (!Number.isSafeInteger(value.expectedPublished) ||
            Number(value.expectedPublished) < 1)) ||
        (value.operation === 'promote' &&
          (value.expectedSource === null ||
            typeof value.expectedDigest !== 'string' ||
            !/^[a-f0-9]{64}$/.test(value.expectedDigest)))
      )
        throw new ConfigError('Invalid runtime source request.');
      const snapshot = await services.config.runtimeSnapshot(
        principal,
        key,
        value.expectedSource as number | null,
      );
      res.json(
        issueRuntimeTicket(runtimeKeys, principal, snapshot, {
          target: value.target as Scope['environment'],
          operation: value.operation as 'compare' | 'promote',
          requestId: value.requestId,
          expectedTarget: value.expectedTarget as number,
          expectedPublished: value.expectedPublished as number | null,
          expectedDigest: value.expectedDigest as string | undefined,
        }),
      );
    },
  );
  router.post(
    '/api/services/config/:key/runtime-target',
    runtimeBurstLimit,
    serviceRateLimit(rateState, scope, 'config-runtime-target', 60),
    async (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      if (!runtimeKeys) throw new ConfigError('Cross-runtime config not configured.', 503);
      if (!req.get('authorization'))
        throw new RequestError('Application operator token required.', 401);
      const key = req.params.key;
      if (typeof key !== 'string') throw new RequestError('Invalid config key.');
      const principal = await actor(req, key),
        ticket = verifyRuntimeTicket(runtimeKeys, principal, key, body(req));
      res.json(
        await services.config.applyRuntimeSnapshot(
          principal,
          key,
          ticket.source,
          ticket.operation,
          ticket.requestId,
          ticket.expectedTarget,
          ticket.expectedPublished,
        ),
      );
    },
  );
  router.post('/api/services/config/:key', async (req, res) => {
    const { key } = req.params;
    const principal = await actor(req, key);
    const value = body(req);
    const revision = value.revision;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
      throw new ConfigError('A current revision is required.');
    switch (value.action) {
      case 'timeline':
        if (
          value.before !== undefined &&
          (typeof value.before !== 'number' ||
            !Number.isSafeInteger(value.before) ||
            value.before < 1)
        )
          throw new ConfigError('Invalid timeline cursor.');
        res.json(
          await services.config.timeline(principal, key, value.before as number | undefined),
        );
        break;
      case 'certify-safe':
      case 'revoke-safe':
        if (typeof value.digest !== 'string' || !/^[a-f0-9]{64}$/.test(value.digest))
          throw new ConfigError('Revision digest required.');
        res.json(
          await services.config.certifySafe(
            principal,
            key,
            revision,
            value.digest,
            value.action === 'revoke-safe',
          ),
        );
        break;
      case 'set-flag-reference':
        if (typeof value.consumer !== 'string' || typeof value.present !== 'boolean')
          throw new ConfigError('Consumer and presence are required.');
        res.json(
          await services.config.setFlagReference(principal, key, value.consumer, value.present),
        );
        break;
      case 'schedule-publish':
        res.json(
          await services.config.requestScheduledPublish(
            principal,
            key,
            revision,
            value.dueAt,
            value.digest,
          ),
        );
        break;
      case 'search':
        res.json(await services.config.search(principal, key, revision, value.query));
        break;
      case 'export':
        res.json(await services.config.exportRevision(principal, key, revision));
        break;
      case 'review-import':
        res.json(services.config.reviewImport(principal, key, value.snapshot));
        break;
      case 'preview-rollout':
        res.json(
          await services.config.previewRollout(
            principal,
            key,
            revision,
            value.subject,
            value.version,
            value.traits,
          ),
        );
        break;
      case 'schedule':
        res.json(await services.config.schedule(principal, key, revision, value.due, value.stages));
        break;
      case 'cancel-release':
      case 'halt-release':
        if (typeof value.requestId !== 'string')
          throw new ConfigError('Release request ID required.');
        res.json(
          await services.config.stopRelease(
            principal,
            key,
            value.requestId,
            value.action === 'cancel-release' ? 'cancelled' : 'halted',
          ),
        );
        break;
      case 'archive-flag':
        res.json(await services.config.archiveFlag(principal, key, revision));
        break;
      case 'emergency-disable':
      case 'emergency-rollback':
        if (
          typeof value.expectedPublished !== 'number' ||
          !Number.isSafeInteger(value.expectedPublished) ||
          value.expectedPublished < 1
        )
          throw new ConfigError('Current published revision required.');
        if (value.action === 'emergency-rollback') {
          if (typeof value.from !== 'number' || !Number.isSafeInteger(value.from) || value.from < 1)
            throw new ConfigError('Prior published revision required.');
          res.json(
            await services.config.emergencyRollback(
              principal,
              key,
              revision,
              value.expectedPublished,
              value.from,
            ),
          );
        } else {
          res.json(
            await services.config.emergencyDisable(
              principal,
              key,
              revision,
              value.expectedPublished,
            ),
          );
        }
        break;
      case 'validate-draft':
        if (Object.keys(value).length !== 3 || !Object.hasOwn(value, 'value'))
          throw new ConfigError('Invalid validation request.');
        res.json(await services.config.validateDraft(principal, key, value.value, revision));
        break;
      case 'save':
        res.json(await services.config.saveDraft(principal, key, value.value, revision));
        break;
      case 'submit':
        res.json(await services.config.submit(principal, key, revision));
        break;
      case 'approve':
        res.json(await services.config.approve(principal, key, revision));
        break;
      case 'reject':
        res.json(await services.config.reject(principal, key, revision));
        break;
      case 'restore':
        if (typeof value.from !== 'number' || !Number.isSafeInteger(value.from) || value.from < 1)
          throw new ConfigError('Select a previously published revision.');
        if (
          value.expectedPublished !== undefined &&
          value.expectedPublished !== null &&
          (typeof value.expectedPublished !== 'number' ||
            !Number.isSafeInteger(value.expectedPublished) ||
            value.expectedPublished < 1)
        )
          throw new ConfigError('Invalid expected published revision.');
        res.json(
          await services.config.restore(
            principal,
            key,
            value.from,
            revision,
            value.expectedPublished as number | null | undefined,
          ),
        );
        break;
      default:
        throw new ConfigError('Unknown config action.');
    }
  });
  return router;
}
