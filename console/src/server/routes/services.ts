import { trackRequest } from '../hosting-security.js';
import { traceServiceRequest } from '../telemetry.js';
import { Router, type Request, type Response } from 'express';
import { consoleReadOperations } from '@saplings/catalog';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import { environmentAllowed } from '../middleware/operator-policy.js';

export type ServiceTarget = {
  origin: string;
  projectId: string;
  tenantId: string;
  environment?: 'development' | 'staging' | 'production' | 'test';
};

const targetKey = (project: string, tenant: string) => JSON.stringify([project, tenant]);
const environments = ['development', 'staging', 'production', 'test'];
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/;

export function serviceRoutes(targets: ServiceTarget[] = []) {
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
    if (route === 'miner' || ['operations/revenue-metric','operations/invoice-detail','operations/invoice-reconciliation','operations/invoice-provider-check','operations/subscription-quote','operations/subscription-quote-approval','operations/refund-review','operations/plan-entitlement-mapping','operations/subscription-quote-inspect','operations/usage-trends'].includes(route))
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
    if(route==='operations/integration-impact'){
      for(const key of ['adapter','replacement']){const value=req.query[key];if(typeof value!=='string'||! /^[a-z0-9][a-z0-9-]{0,79}$/.test(value))throw new InputError('Invalid integration replacement query.');url.searchParams.set(key,value);}
    }
    if (typeof req.query.before === 'string') url.searchParams.set('before', req.query.before);
    if(route==='operations/support-ticket-detail') for(const key of ['ticket','internal']) if(typeof req.query[key]==='string') url.searchParams.set(key,req.query[key]);
    if (['operations/storage-inventory','operations/storage-usage'].includes(route) && typeof req.query.domain === 'string')
      url.searchParams.set('domain', req.query.domain);
    const cancellation = new AbortController();
    const cancel = () => { if (!res.writableEnded) cancellation.abort(); };
    res.once('close', cancel);
    try {
      const response = await traceServiceRequest(() => fetch(url, {
        method: req.method,
        redirect: 'error',
        signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(route === 'operations/ai' ? 20000 : 5000)]),
        headers: {
          Authorization: 'Bearer ' + operator,
          'x-saplings-project': projectId,
          'x-saplings-tenant': tenantId,
          ...(selected !== 'default' && { 'x-saplings-environment': selected }),
          'content-type': 'application/json',
        },
        body: payload,
      }));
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
      if (!cancellation.signal.aborted) throw new InputError('Application service is unavailable.', 502);
    } finally { res.off('close', cancel); }
    });
  }
  router.get(`${base}/config`, (req, res) => forward(req, res, 'config'));
  router.get(`${base}/config/:key`, (req, res) =>
    forward(req, res, 'config/' + encodeURIComponent(req.params.key)),
  );
  router.post(`${base}/config/:key`, (req, res) =>
    forward(req, res, 'config/' + encodeURIComponent(req.params.key)),
  );
  router.get(`${base}/miner`, (req, res) => forward(req, res, 'miner'));
  router.post(`${base}/miner`, (req, res) => forward(req, res, 'miner'));
  router.get(base+'/operations/machine-credentials',(req,res)=>forward(req,res,'operations/machine-credentials'));
  router.post(base+'/operations/machine-credentials',(req,res)=>{if(!['admin','operator'].includes(currentOperator(res).role))throw new InputError('Console operator required.',403);return forward(req,res,'operations/machine-credentials');});
  router.get(base+'/operations/integration-impact',(req,res)=>forward(req,res,'operations/integration-impact'));
  router.post(base+'/operations/storage-governance',(req,res)=>{
    const grant=currentOperator(res);
    if (!['admin','operator'].includes(grant.role) || grant.id.startsWith('emergency:'))
      throw new InputError('Console operator required.',403);
    res.set('Cache-Control','private, no-store');
    return forward(req,res,'operations/storage-governance');
  });
  router.get(base+'/operations/support-ticket-detail',(req,res)=>forward(req,res,'operations/support-ticket-detail'));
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
