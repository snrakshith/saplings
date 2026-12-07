import { trackRequest } from '../hosting-security.js';
import { traceServiceRequest } from '../telemetry.js';
import { Router, type Request, type Response } from 'express';
import { consoleReadOperations } from '@saplings/catalog';
import { InputError, object } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';
import type { DraftRepository } from '../draft-repository.js';
import { domainId } from '../../onboarding.js';
import { isEnvironment } from '../../environments.js';

export type ServiceTarget = {
  origin: string;
  projectId: string;
  tenantId: string;
  environment?: 'development' | 'staging' | 'production' | 'test';
};

const targetKey = (project: string, tenant: string) => JSON.stringify([project, tenant]);
const environments = ['development', 'staging', 'production', 'test'];
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;

export function serviceRoutes(targets: ServiceTarget[] = [], drafts?: DraftRepository) {
  const router = Router();
  const origins = new Map<string, Map<string, URL>>();
  for (const target of targets) {
    if (
      !target ||
      typeof target.origin !== 'string' ||
      typeof target.projectId !== 'string' ||
      !identifier.test(target.projectId) ||
      typeof target.tenantId !== 'string' ||
      !identifier.test(target.tenantId) ||
      (target.environment !== undefined && !environments.includes(target.environment))
    )
      throw new Error('Invalid service target.');
    const origin = new URL(target.origin);
    if (
      !['https:', 'http:'].includes(origin.protocol) ||
      (origin.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(origin.hostname)) ||
      origin.username ||
      origin.password ||
      origin.search ||
      origin.hash ||
      origin.pathname !== '/'
    )
      throw new Error('Invalid service origin.');
    const key = targetKey(target.projectId, target.tenantId);
    const scoped = origins.get(key) ?? new Map<string, URL>();
    const environment = target.environment ?? 'default';
    if (scoped.has(environment)) throw new Error('Duplicate service target.');
    scoped.set(environment, origin);
    origins.set(key, scoped);
  }

  const base = '/projects/:projectId/tenants/:tenantId/services';
  router.get(base + '/targets', (req, res) => {
    const { projectId, tenantId } = req.params;
    if (typeof projectId !== 'string' || typeof tenantId !== 'string')
      throw new InputError('Invalid service scope.', 400);
    res.json({
      environments: [...(origins.get(targetKey(projectId, tenantId))?.keys() ?? [])]
        .filter((environment) => environmentAllowed(currentOperator(res), environment))
        .sort(),
    });
  });
  async function forward(req: Request, res: Response, route: string) {
    return trackRequest(req, async () => {
      const { projectId, tenantId } = req.params;
      if (typeof projectId !== 'string' || typeof tenantId !== 'string')
        throw new InputError('Invalid service scope.', 400);
      if (
        route === 'miner' ||
        [
          'operations/revenue-metric',
          'operations/invoice-detail',
          'operations/invoice-reconciliation',
          'operations/invoice-provider-check',
          'operations/subscription-quote',
          'operations/subscription-quote-approval',
          'operations/refund-review',
          'operations/plan-entitlement-mapping',
          'operations/subscription-quote-inspect',
          'operations/usage-trends',
        ].includes(route)
      )
        res.set('Cache-Control', 'private, no-store');
      const selected = req.get('x-saplings-environment') ?? 'default';
      const origin = origins.get(targetKey(projectId, tenantId))?.get(selected);
      if (!origin) throw new InputError('This tenant has no configured service target.', 404);
      const operator = req.get('x-saplings-operator');
      if (!operator || !/^\S{16,8192}$/.test(operator))
        throw new InputError('Enter an application operator token.', 401);
      const payload = req.method === 'POST' ? JSON.stringify(req.body) : undefined;
      if (payload && Buffer.byteLength(payload) > 96 * 1024)
        throw new InputError('Service request is too large.', 413);
      const url = new URL('/api/services/' + route, origin);
      if (route === 'operations/integration-impact') {
        for (const key of ['adapter', 'replacement']) {
          const value = req.query[key];
          if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(value))
            throw new InputError('Invalid integration replacement query.');
          url.searchParams.set(key, value);
        }
      }
      if (typeof req.query.before === 'string') url.searchParams.set('before', req.query.before);
      if (route === 'operations/support-ticket-detail')
        for (const key of ['ticket', 'internal'])
          if (typeof req.query[key] === 'string') url.searchParams.set(key, req.query[key]);
      if (
        ['operations/storage-inventory', 'operations/storage-usage'].includes(route) &&
        typeof req.query.domain === 'string'
      )
        url.searchParams.set('domain', req.query.domain);
      const cancellation = new AbortController();
      const cancel = () => {
        if (!res.writableEnded) cancellation.abort();
      };
      res.once('close', cancel);
      try {
        const response = await traceServiceRequest(() =>
          fetch(url, {
            method: req.method,
            redirect: 'error',
            signal: AbortSignal.any([
              cancellation.signal,
              AbortSignal.timeout(route === 'operations/ai' ? 20000 : 5000),
            ]),
            headers: {
              Authorization: 'Bearer ' + operator,
              'x-saplings-project': projectId,
              'x-saplings-tenant': tenantId,
              ...(selected !== 'default' && { 'x-saplings-environment': selected }),
              'content-type': 'application/json',
            },
            body: payload,
          }),
        );
        if (!response.headers.get('content-type')?.startsWith('application/json') || !response.body)
          throw new Error('Invalid service response');
        const reader = response.body.getReader();
        const parts: Uint8Array[] = [];
        let size = 0;
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.length;
          if (size > 2 * 1024 * 1024) {
            await reader.cancel();
            throw new Error('Service response too large');
          }
          parts.push(chunk.value);
        }
        res.status(response.status).json(JSON.parse(Buffer.concat(parts).toString('utf8')));
      } catch {
        if (!cancellation.signal.aborted)
          throw new InputError('Application service is unavailable.', 502);
      } finally {
        res.off('close', cancel);
      }
    });
  }
  // Two separately authenticated, host-registered runtime requests. The signed
  // snapshot is forwarded server-to-server and is never returned to the browser.
  router.post(base + '/config/:key/cross-runtime', async (req, res) =>
    trackRequest(req, async () => {
      res.set('Cache-Control', 'private, no-store');
      const { projectId, tenantId, key } = req.params,
        grant = currentOperator(res),
        input = req.body;
      const source = req.get('x-saplings-environment'),
        target = input?.target;
      const token = req.get('x-saplings-operator'),
        targetToken = req.get('x-saplings-target-operator');
      const validEnvs = ['development', 'staging', 'production'];
      if (
        typeof projectId !== 'string' ||
        typeof tenantId !== 'string' ||
        typeof key !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(key) ||
        !source ||
        !validEnvs.includes(source) ||
        typeof target !== 'string' ||
        !validEnvs.includes(target) ||
        source === target ||
        !environmentAllowed(grant, source) ||
        !environmentAllowed(grant, target) ||
        grant.id.startsWith('emergency:') ||
        (grant.role !== 'admin' && !grant.projects.includes(projectId))
      )
        throw new InputError('Cross-runtime scope denied.', 403);
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some(
          (k) =>
            ![
              'operation',
              'target',
              'requestId',
              'expectedSource',
              'expectedDigest',
              'expectedTarget',
              'expectedPublished',
            ].includes(k),
        ) ||
        !['compare', 'promote'].includes(input.operation) ||
        typeof input.requestId !== 'string' ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(input.requestId) ||
        (input.operation === 'promote' &&
          (!['admin', 'operator'].includes(grant.role) ||
            validEnvs.indexOf(source) >= validEnvs.indexOf(target)))
      )
        throw new InputError('Invalid cross-runtime operation.', 403);
      if (
        !token ||
        !targetToken ||
        !/^\S{16,8192}$/.test(token) ||
        !/^\S{16,8192}$/.test(targetToken)
      )
        throw new InputError('Both application operator tokens required.', 401);
      const scoped = origins.get(targetKey(projectId, tenantId)),
        from = scoped?.get(source),
        to = scoped?.get(target);
      if (!from || !to || from.href === to.href)
        throw new InputError('Distinct configured runtime origins required.', 409);
      const runtimeKey = key;
      const runtimeProject = projectId;
      const runtimeTenant = tenantId;
      const cancel = new AbortController(),
        closed = () => {
          if (!res.writableEnded) cancel.abort();
        };
      res.once('close', closed);
      async function call(
        origin: URL,
        environment: string,
        credential: string,
        action: string,
        body: unknown,
      ) {
        const raw = JSON.stringify(body);
        if (Buffer.byteLength(raw) > 96 * 1024)
          throw new InputError('Runtime request exceeds budget.', 413);
        const response = await traceServiceRequest(() =>
          fetch(
            new URL(
              '/api/services/config/' + encodeURIComponent(runtimeKey) + '/runtime-' + action,
              origin,
            ),
            {
              method: 'POST',
              redirect: 'error',
              signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(5000)]),
              headers: {
                Authorization: 'Bearer ' + credential,
                'x-saplings-project': runtimeProject,
                'x-saplings-tenant': runtimeTenant,
                'x-saplings-environment': environment,
                'content-type': 'application/json',
              },
              body: raw,
            },
          ),
        );
        if (!response.ok) {
          await response.body?.cancel();
          throw new InputError(
            'Runtime ' + action + ' rejected request.',
            [400, 401, 403, 404, 409, 413, 429, 503].includes(response.status)
              ? response.status
              : 502,
          );
        }
        if (!response.headers.get('content-type')?.startsWith('application/json') || !response.body)
          throw new InputError('Invalid runtime response.', 502);
        const reader = response.body.getReader(),
          parts: Uint8Array[] = [];
        let size = 0;
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          size += chunk.value.length;
          if (size > 96 * 1024) {
            await reader.cancel();
            throw new InputError('Runtime response exceeds budget.', 502);
          }
          parts.push(chunk.value);
        }
        return JSON.parse(Buffer.concat(parts).toString('utf8'));
      }
      try {
        const ticket = await call(from, source, token, 'source', input);
        const result = await call(to, target, targetToken, 'target', ticket);
        // Redact to the exact response shape; no signed snapshot, config value or credential.
        if (input.operation === 'compare') {
          if (
            !result?.source ||
            !result?.target ||
            result.source.environment !== source ||
            result.target.environment !== target ||
            !Number.isSafeInteger(result.source.published) ||
            result.source.published < 1 ||
            typeof result.source.digest !== 'string' ||
            !/^[a-f0-9]{64}$/.test(result.source.digest) ||
            !Number.isSafeInteger(result.target.latest) ||
            result.target.latest < 0 ||
            (result.target.published !== null &&
              (!Number.isSafeInteger(result.target.published) ||
                result.target.published < 1 ||
                result.target.published > result.target.latest)) ||
            !Array.isArray(result.fields) ||
            result.fields.length > 256 ||
            result.fields.some(
              (x: unknown) =>
                !x ||
                typeof x !== 'object' ||
                typeof (x as { key?: unknown }).key !== 'string' ||
                !['same', 'changed', 'source-only', 'target-only'].includes(
                  String((x as { state?: unknown }).state),
                ),
            )
          )
            throw new InputError('Invalid comparison response.', 502);
          res.json({
            source: {
              environment: source,
              published: result.source.published,
              digest: result.source.digest,
            },
            target: {
              environment: target,
              latest: result.target.latest,
              published: result.target.published,
              archived: result.target.archived === true,
            },
            fields: result.fields.map((x: { key: string; state: string }) => ({
              key: x.key,
              state: x.state,
            })),
          });
        } else {
          if (
            !Number.isSafeInteger(result?.revision) ||
            result.revision < 1 ||
            !['draft', 'submitted', 'published', 'rejected'].includes(result.state) ||
            !result.promotion ||
            result.promotion.environment !== source ||
            result.promotion.digest !== input.expectedDigest
          )
            throw new InputError('Invalid promotion receipt; reconcile target history.', 502);
          res.json({
            revision: result.revision,
            state: result.state,
            promotion: {
              environment: source,
              revision: result.promotion.revision,
              digest: result.promotion.digest,
            },
            replayed: result.replayed === true,
          });
        }
      } catch (error) {
        if (!cancel.signal.aborted)
          throw error instanceof InputError
            ? error
            : new InputError(
                'Runtime comparison or promotion unavailable; reconcile target history before retry.',
                502,
              );
      } finally {
        res.off('close', closed);
      }
    }),
  );
  router.get(`${base}/config`, (req, res) => forward(req, res, 'config'));
  router.get(`${base}/config/:key`, (req, res) =>
    forward(req, res, 'config/' + encodeURIComponent(req.params.key)),
  );
  router.post(`${base}/config/:key`, (req, res) =>
    forward(req, res, 'config/' + encodeURIComponent(req.params.key)),
  );
  router.get(`${base}/miner`, (req, res) => forward(req, res, 'miner'));
  router.post(`${base}/miner`, (req, res) => forward(req, res, 'miner'));
  router.get(base + '/operations/machine-credentials', (req, res) =>
    forward(req, res, 'operations/machine-credentials'),
  );
  router.post(base + '/operations/machine-credentials', (req, res) => {
    if (!['admin', 'operator'].includes(currentOperator(res).role))
      throw new InputError('Console operator required.', 403);
    return forward(req, res, 'operations/machine-credentials');
  });
  router.get(base + '/operations/integration-impact', (req, res) =>
    forward(req, res, 'operations/integration-impact'),
  );
  router.post(base + '/operations/storage-governance', (req, res) => {
    const grant = currentOperator(res);
    if (!['admin', 'operator'].includes(grant.role) || grant.id.startsWith('emergency:'))
      throw new InputError('Console operator required.', 403);
    res.set('Cache-Control', 'private, no-store');
    return forward(req, res, 'operations/storage-governance');
  });
  router.get(base + '/operations/support-ticket-detail', (req, res) =>
    forward(req, res, 'operations/support-ticket-detail'),
  );
  router.post(base + '/operations/onboarding', async (req, res) => {
    const grant = currentOperator(res);
    const { projectId, tenantId } = req.params;
    const environment = req.get('x-saplings-environment');
    const input = object(req.body);
    if (
      !drafts ||
      typeof projectId !== 'string' ||
      typeof tenantId !== 'string' ||
      !environment ||
      !isEnvironment(environment) ||
      !environmentAllowed(grant, environment) ||
      grant.id.startsWith('emergency:') ||
      typeof input.domain !== 'string' ||
      !domainId(input.domain)
    )
      throw new InputError('Invalid onboarding scope.', 403);
    const mutation =
      input.action === 'apply' || input.action === 'rollback' || input.action === 'provision';
    if (mutation && (!['admin', 'operator'].includes(grant.role) || environment === 'production'))
      throw new InputError('Onboarding mutation denied.', 403);
    if (!mutation && !['verify', 'evidence', 'recover', 'fixture'].includes(String(input.action)))
      throw new InputError('Unknown onboarding action.');
    const saved = (await drafts.environmentSetup(projectId, tenantId, environment))[input.domain];
    if (!saved || saved.revision !== input.revision)
      throw new InputError('Setup draft changed; reload before continuing.', 409);
    req.body = {
      domain: input.domain,
      revision: saved.revision,
      values: saved.values,
      action: input.action,
      ...((mutation || input.action === 'recover') && {
        expected: input.expected,
        operationKey: input.operationKey,
        ...(input.action === 'rollback' && { priorOperationKey: input.priorOperationKey }),
      }),
    };
    return forward(req, res, 'operations/onboarding');
  });
  for (const [section] of consoleReadOperations) {
    router.get(base + '/operations/' + section, (req, res) =>
      forward(req, res, 'operations/' + section),
    );
  }
  for (const section of [
    'billing',
    'revenue-metric',
    'entitlements',
    'quotas',
    'support-tickets',
    'notification-templates',
    'webhook-receipts',
    'notification-preview',
    'notification-governance',
    'webhook-endpoints',
    'notification-preferences',
    'notification-delivery-fixtures',
    'notification-delivery-management',
    'integration-inventory',
    'billing-quote',
    'plan-entitlement-mapping',
    'subscription-quote-inspect',
    'refund-review',
    'subscription-lifecycle',
    'usage-trends',
    'subscription-quote',
    'subscription-quote-approval',
    'invoice-detail',
    'invoice-reconciliation',
    'invoice-provider-check',
    'plans',
    'coupons',
    'security-findings',
    'security-finding-history',
    'reports',
    'reports-export',
    'domain-export',
    'billing-schedules',
    'ai',
    'ai-reservations',
    'plugins',
    'governance',
    'inbox',
    'jobs',
    'outbox',
    'retention',
    'retention-requests',
    'approvals',
  ]) {
    router.post(base + '/operations/' + section, (req, res) =>
      forward(req, res, 'operations/' + section),
    );
  }
  return router;
}
