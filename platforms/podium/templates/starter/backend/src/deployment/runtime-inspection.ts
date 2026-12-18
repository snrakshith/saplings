import { createHash, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { IdentityError, type IdentityPlatform } from '@saplings/sdk/kingsman';
import type { harborTraffic } from '../platform/harbor-traffic.js';
type Scope = { projectId: string; tenantId: string; environment: string };
type Traffic = ReturnType<ReturnType<typeof harborTraffic>['snapshot']>;
const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const digest = (s: string) => createHash('sha256').update(s).digest();
export function runtimeInspectionRoutes(
  scope: Scope,
  identity: IdentityPlatform,
  traffic: () => Promise<Traffic | undefined>,
  secret: string | undefined,
  adminSecret?: string,
): Router {
  const router = Router();
  if (adminSecret !== undefined) {
    if (!/^[A-Za-z0-9._~-]{32,256}$/.test(adminSecret) || adminSecret === secret)
      throw Error('Separate runtime administration credential required');
    const adminExpected = digest('Bearer ' + adminSecret);
    router.post('/api/runtime/kingsman-admin', async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const auth = req.get('authorization') ?? '';
      if (auth.length > 512 || !timingSafeEqual(digest(auth), adminExpected))
        return res.sendStatus(401);
      const b = req.body;
      if (
        !b ||
        typeof b !== 'object' ||
        Array.isArray(b) ||
        Object.keys(b).sort().join(',') !== 'actor,operation,requestId,target' ||
        !id(b.requestId) ||
        typeof b.actor !== 'string' ||
        !b.actor ||
        b.actor.length > 256 ||
        !b.target ||
        Object.keys(b.target).sort().join(',') !== 'environment,projectId,tenantId' ||
        b.target.projectId !== scope.projectId ||
        b.target.tenantId !== scope.tenantId ||
        b.target.environment !== scope.environment
      )
        return res.sendStatus(403);
      try {
        const op = b.operation;
        if (!op || typeof op !== 'object' || Array.isArray(op)) return res.sendStatus(400);
        const result =
          op.action === 'status' && Object.keys(op).length === 1
            ? await identity.runtimeAdmin.snapshot()
            : await identity.runtimeAdmin.mutate(b.actor, b.requestId, op);
        return res.json({ target: scope, requestId: b.requestId, realm: identity.realm, result });
      } catch (e) {
        return res
          .status(
            e instanceof IdentityError && [400, 403, 404, 409, 503].includes(e.status)
              ? e.status
              : 502,
          )
          .json({ error: 'Runtime administration rejected or unavailable.' });
      }
    });
  }
  if (secret === undefined) return router;
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(secret))
    throw Error('Independent runtime inspection token required');
  const expected = digest('Bearer ' + secret);
  router.post('/api/runtime/inspection', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const auth = req.get('authorization') ?? '';
    if (auth.length > 512 || !timingSafeEqual(digest(auth), expected)) return res.sendStatus(401);
    const input = req.body as { target?: Scope; requestId?: string; view?: string } | undefined;
    if (
      !input ||
      Object.keys(input).sort().join(',') !== 'requestId,target,view' ||
      !id(input.requestId) ||
      !input.target ||
      Object.keys(input.target).sort().join(',') !== 'environment,projectId,tenantId' ||
      input.target.projectId !== scope.projectId ||
      input.target.tenantId !== scope.tenantId ||
      input.target.environment !== scope.environment
    )
      return res.sendStatus(403);
    if (input.view === 'kingsman') {
      const config = identity.config,
        clients = await identity.runtimeAdmin.clients();
      if (clients.length > 200 || clients.some((c) => !id(c.clientId))) return res.sendStatus(503);
      return res.json({
        target: scope,
        requestId: input.requestId,
        view: input.view,
        result: {
          realm: identity.realm,
          state: config.spec.state ?? 'active',
          issuer: identity.issuer,
          clients: clients.map((c) => ({
            clientId: c.clientId,
            enabled: c.enabled !== false,
            accessType: c.accessType,
            authorizationCode: c.grants?.authorizationCode === true,
            refreshToken: c.grants?.refreshToken === true,
            redirectCount: c.redirectUris?.length ?? 0,
          })),
          refreshReuseDetection: config.spec.tokens.refreshToken.reuseDetection,
          observedAt: Date.now(),
        },
      });
    }
    if (input.view === 'harbor') {
      const snapshot = await traffic();
      if (!snapshot) return res.sendStatus(503);
      return res.json({
        target: scope,
        requestId: input.requestId,
        view: input.view,
        result: snapshot,
      });
    }
    return res.sendStatus(400);
  });
  return router;
}
