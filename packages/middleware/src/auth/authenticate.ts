import type { Middleware, Request } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';
import { policyBudget, type PolicyBudgetOptions } from '../reliability/budget.js';
import { singletonHeader, headerToken } from '../security/headers.js';
import {
  adoptVerifiedIdentity,
  clearVerifiedPrincipal,
  type CredentialKind,
  type VerifiedIdentity,
} from './principal.js';

export type CredentialVerifier = (
  credential: string,
  req: Request,
  signal: AbortSignal,
) => VerifiedIdentity | undefined | Promise<VerifiedIdentity | undefined>;
export interface AuthenticationOptions extends PolicyBudgetOptions {
  bearer?: CredentialVerifier;
  apiKey?: CredentialVerifier;
  service?: CredentialVerifier;
  session?: { cookieName: string; verify: CredentialVerifier };
  maxCredentialBytes?: number;
}

/** Exact cookie name, with duplicates rejected. No percent-decoding or implicit cookie fallback. */
export function credentialCookie(req: Request, name: string): string | undefined {
  const cookie = singletonHeader(req, 'cookie');
  if (cookie === undefined) return undefined;
  if (cookie.length > 16_384)
    throw new HttpError('INVALID_CREDENTIALS', 'Invalid credentials', 401);
  const found = cookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.split('=', 1)[0].trim() === name);
  if (found.length > 1) throw new HttpError('AMBIGUOUS_CREDENTIALS', 'Ambiguous credentials', 401);
  if (found.length === 0) return undefined;
  const equals = found[0].indexOf('=');
  if (equals < 0) throw new HttpError('INVALID_CREDENTIALS', 'Invalid credentials', 401);
  return found[0].slice(equals + 1);
}

const invalid = () => new HttpError('UNAUTHENTICATED', 'Invalid or missing credentials', 401);
export function authenticate(options: AuthenticationOptions): Middleware {
  const run = policyBudget(options);
  const max = options.maxCredentialBytes ?? 8192;
  if (!Number.isSafeInteger(max) || max < 1 || max > 16_384)
    throw new TypeError('Invalid credential limit');
  const session = options.session && { ...options.session };
  if (
    session &&
    (!headerToken.test(session.cookieName) ||
      session.cookieName.length > 128 ||
      typeof session.verify !== 'function')
  )
    throw new TypeError('Invalid session verifier');
  const verifiers = {
    bearer: options.bearer,
    apiKey: options.apiKey,
    service: options.service,
    session: session?.verify,
  };
  if (
    !Object.values(verifiers).some((verify) => typeof verify === 'function') ||
    Object.values(verifiers).some((verify) => verify !== undefined && typeof verify !== 'function')
  )
    throw new TypeError('At least one valid credential verifier required');
  return async (req, res, next) => {
    const correlation = req.sapling?.correlationId;
    clearVerifiedPrincipal(req);
    res.setHeader('Cache-Control', 'no-store');
    try {
      const candidates: { kind: Exclude<CredentialKind, 'gateway' | 'host'>; value: string }[] = [];
      const authorization = singletonHeader(req, 'authorization');
      if (authorization !== undefined) {
        if (authorization.length > max + 16) throw invalid();
        const match = /^(Bearer|ApiKey|Service) ([^ ]+)$/i.exec(authorization);
        if (!match) throw invalid();
        const scheme = match[1].toLowerCase();
        candidates.push({
          kind: scheme === 'apikey' ? 'apiKey' : scheme === 'service' ? 'service' : 'bearer',
          value: match[2],
        });
      }
      const apiKey = singletonHeader(req, 'x-api-key');
      if (apiKey !== undefined) candidates.push({ kind: 'apiKey', value: apiKey });
      if (session) {
        const token = credentialCookie(req, session.cookieName);
        if (token !== undefined) candidates.push({ kind: 'session', value: token });
      }
      if (singletonHeader(req, 'x-sapling-assertion') !== undefined || candidates.length > 1)
        throw new HttpError('AMBIGUOUS_CREDENTIALS', 'Ambiguous credentials', 401);
      const candidate = candidates[0];
      if (
        !candidate ||
        !candidate.value ||
        candidate.value.length > max ||
        !/^[A-Za-z0-9._~+/=-]+$/.test(candidate.value)
      )
        throw invalid();
      const verify = verifiers[candidate.kind];
      if (!verify) throw invalid();
      let identity: VerifiedIdentity | undefined;
      try {
        identity = await run(req, 'authenticate', (signal) => verify(candidate.value, req, signal));
      } catch {
        throw new HttpError(
          'AUTH_PROVIDER_UNAVAILABLE',
          'Authentication provider unavailable',
          503,
        );
      }
      if (!identity) throw invalid();
      adoptVerifiedIdentity(req, identity, candidate.kind, correlation);
    } catch (error) {
      clearVerifiedPrincipal(req);
      if (res.writableEnded || res.destroyed) return;
      return next(error);
    }
    next();
  };
}
