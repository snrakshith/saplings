import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { MemoryRateLimitStore } from './generated/middleware/dist/index.js';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { modules } from '../../shared/modules.ts';
import type { Repositories } from '../db/contracts.ts';
import { asyncRoute, errorHandler } from './errors.ts';
import { requestContext, ingress, sapRateLimit, boundedJson } from './middleware.ts';
import {pulseSdkRouter} from '../modules/pulse/operations-router.ts';
import {pigeonSdkRouter} from '../modules/pigeon/delivery-router.ts';
import {sdkPublicRouter} from '../modules/siza/sdk-router.ts';
import { publicSizaRouter } from '../modules/siza/public-router.ts';
import {HarborUpstreams} from '../modules/harbor/upstream.ts';
import {gatewayRouter} from '../modules/harbor/runtime.ts';
import { moduleRouters } from './registry.ts';

import { identityRouter, sessionAuth, requirePermission } from '../identity/router.ts';

import type { OidcService } from '../identity/oidc.ts';

export function createApp(repos: Repositories, dist?: string, oidc?: OidcService, harborUpstreams=HarborUpstreams.configured(process.env)) {
  const app = express();
  app.disable('x-powered-by');
  const rateStore = new MemoryRateLimitStore();
  app.use(requestContext, helmet());
  // Independent coarse socket-level admission also covers malformed ingress before
  // shared context is available; accepted traffic still uses tighter shared limits.
  app.use(rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: false, legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: 'rate_limited', requestId: res.locals.requestId }) }));
  app.use(ingress, sapRateLimit(rateStore, 'global', 300));
  app.get('/api/health', (_req, res) => res.set('Cache-Control', 'no-store').json({ status: 'alive' }));
  app.get('/api/ready', asyncRoute(async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try { await repos.ping(); res.json({ status: 'ready' }); }
    catch { res.status(503).json({ status: 'not_ready' }); }
  }));
  app.use('/api', sapRateLimit(rateStore, 'api', 120));
  // Gateway ingress uses bounded raw JSON parsing and a separate consumer auth boundary.
  app.use('/api/gateway/harbor',gatewayRouter(repos,harborUpstreams));
  app.use('/api/gateway/harbor',(_req,res)=>res.status(404).json({error:'gateway_route_not_found',requestId:res.locals.requestId}));
  // Authenticated direct attachments require a bounded base64 envelope above the default JSON ceiling.
  app.post('/api/siza/support/tickets/:id/attachments/upload',sessionAuth(repos.identity),requirePermission('write'),boundedJson(360 * 1024));
  app.use('/api', boundedJson(256 * 1024));
  app.use('/api/sdk/pulse',pulseSdkRouter(repos));
  app.use('/api/sdk/pigeon',pigeonSdkRouter(repos));
  app.use('/api/sdk/siza',sdkPublicRouter(repos));
  app.use('/api/public/siza', publicSizaRouter(repos));
  app.use('/api/identity', identityRouter(repos.identity, repos.transaction, oidc));
  app.use('/api', sessionAuth(repos.identity), requirePermission('read'));
  app.get('/api/modules', (_req, res) => res.json({ modules }));
  const routers = moduleRouters(repos,harborUpstreams);
  for (const module of modules) {
    const router = routers[module.id];
    app.use('/api/' + module.id, router);
  }
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_implemented_or_not_found', requestId: res.locals.requestId }));
  if (dist && existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false }));
    // Deep links work; missing static assets must not get an HTML response.
    app.get(['/', ...modules.map(({ id }) => '/' + id)], (_req, res) => res.sendFile(resolve(dist, 'index.html')));
    app.get('*', (req, res, next) => {
      if (!req.accepts('html') || /\.[^/]+$/.test(req.path)) return next();
      res.sendFile(resolve(dist, 'index.html'));
    });
  }
  app.use((_req, res) => res.status(404).json({ error: 'not_found', requestId: res.locals.requestId }));
  app.use(errorHandler);
  return app;
}
