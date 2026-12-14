import { trackRequest } from '../hosting-security.js';
import type { RequestHandler, Response } from 'express';
import type { enterpriseAuthenticator } from './enterprise-auth.js';
import type { browserAuthentication } from '../browser-auth.js';
import {
  consoleGrants,
  operatorMayAccess,
  scopeForPath,
  type ConsoleGrant,
} from './operator-policy.js';
import {deliveryMutationRequiresMfa,deliveryReadAuthorization} from './delivery-access-policy.js';
import { nativeDirectory, nativeResourceAllowed } from './native-resource-policy.js';

export const localRequestsOnly: RequestHandler = (req, res, next) => {
  if (
    !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
    !/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(req.headers.host ?? '')
  ) {
    res.status(403).json({ error: 'Use the local console URL.' });
    return;
  }
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'",
  });
  next();
};

export function currentOperator(res: Response): ConsoleGrant {
  return res.locals.consoleOperator as ConsoleGrant;
}

export function authorizeConsole(
  token: string,
  operators?: unknown,
  enterprise?: ReturnType<typeof enterpriseAuthenticator>,
  browser?: ReturnType<typeof browserAuthentication>,
  managed?: (header: string) => ConsoleGrant | undefined | Promise<ConsoleGrant | undefined>,
): RequestHandler {
  const authenticate = consoleGrants(token, operators);
  return async (req, res, next) =>
    trackRequest(req, async () => {
      res.set('Cache-Control', 'no-store');
      const header = req.get('authorization');
      const identity = header ? undefined : await browser?.identityAuthorization(req);
      let grant = header
        ? (authenticate(header) ??
          (header.startsWith('Bearer scl_') ? await managed?.(header) : await enterprise?.(header)))
        : await enterprise?.(identity?.authorization, identity?.subject);
      if (grant && header && !grant.id.startsWith('sso:') && enterprise?.scopeMachineGrant)
        grant = enterprise.scopeMachineGrant(grant);
      if (!grant) {
        res.status(401).json({ error: 'Enter a valid console access token.' });
        return;
      }
      if (!operatorMayAccess(grant, req.method, req.path, req.get('x-saplings-environment'))) {
        res.status(403).json({ error: 'Console operator permission required.' });
        return;
      }
      // Enterprise sensitive mutations require a verified, recent browser MFA assertion; raw SSO bearer tokens cannot bypass step-up.
      const sensitive = deliveryMutationRequiresMfa(req.method,req.path) || (
        req.method === 'POST' &&
        (/^\/project-provisioning\/operations(?:\/[^/]+\/(?:advance|cancel|retry|reconcile|background|background-revoke))?$/.test(
          req.path,
        ) ||
          /\/(?:runtime-tenant\/offboarding|identity-provisioning|kingsman-admin|harbor-runtime\/approve|services\/operations\/machine-credentials|emergency-access|rotate-secret|configure-slo)$/.test(
            req.path,
          )));
      if (
        sensitive &&
        (grant.machinePrincipal ||
          grant.id.startsWith('emergency:') ||
          (grant.id.startsWith('sso:') && (header || !(await browser?.freshMfa(req)))))
      ) {
        res
          .status(403)
          .json({ error: 'Fresh MFA browser authentication required. Sign in again with MFA.' });
        return;
      }
      if (['POST', 'PUT'].includes(req.method) && !req.is('application/json')) {
        res.status(415).json({ error: 'Send JSON with Content-Type application/json.' });
        return;
      }
      const nativeAuthorization=deliveryReadAuthorization(grant,req.method,req.path,header,identity?.authorization);
      if (
        !(await nativeResourceAllowed(
          enterprise,
          grant,
          nativeAuthorization,
          req.method,
          req.path,
        ))
      ) {
        res.status(403).json({ error: 'Native resource permission required.' });
        return;
      }
      res.locals.consoleOperator = scopeForPath(grant, req.path);
      res.locals.nativeDirectory = nativeDirectory(enterprise, grant, identity?.authorization);
      res.locals.nativeResourceAllowed = (method: string, path: string) =>
        nativeResourceAllowed(enterprise, grant!, deliveryReadAuthorization(grant!,method,path,header,identity?.authorization), method, path);
      if (!res.destroyed) next();
    });
}
