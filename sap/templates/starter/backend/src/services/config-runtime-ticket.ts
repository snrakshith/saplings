import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import {
  ConfigError,
  type Actor,
  type RuntimeSnapshot,
  type Environment,
} from '@saplings/uikit/remote-config';
const envs = ['development', 'staging', 'production'];
const id = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/;
const hash = /^[a-f0-9]{64}$/;
type Operation = 'compare' | 'promote';
type Envelope = {
  version: 1;
  actor: string;
  source: RuntimeSnapshot;
  target: Environment;
  operation: Operation;
  requestId: string;
  issuedAt: number;
  expiresAt: number;
  expectedTarget: number;
  expectedPublished: number | null;
};
export type RuntimeTicket = { envelope: Envelope; signature: string };
export function runtimeTicketConfig(env: Readonly<Record<string, string | undefined>>) {
  const raw = env.SAPLINGS_CONFIG_RUNTIME_SIGNING_KEY,
    publicRaw = env.SAPLINGS_CONFIG_RUNTIME_TRUSTED_KEYS;
  if (!raw && !publicRaw) return undefined;
  const privateKey = raw ? createPrivateKey(raw) : undefined;
  if (privateKey && privateKey.asymmetricKeyType !== 'ed25519')
    throw Error('Config runtime signing key must be Ed25519');
  const parsed = publicRaw ? JSON.parse(publicRaw) : {};
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length > 3 ||
    Object.keys(parsed).some((k) => !envs.includes(k))
  )
    throw Error('Invalid config runtime trusted issuers');
  const publicKeys = new Map(
    Object.entries(parsed).map(([k, v]) => {
      if (typeof v !== 'string') throw Error('Invalid config runtime trusted key');
      const key = createPublicKey(v);
      if (key.asymmetricKeyType !== 'ed25519') throw Error('Trusted key must be Ed25519');
      return [k, key] as const;
    }),
  );
  return { privateKey, publicKeys };
}
type Keys = NonNullable<ReturnType<typeof runtimeTicketConfig>>;
function invalid(): never {
  throw new ConfigError('Invalid or expired runtime promotion ticket.', 403);
}
function shape(e: Envelope) {
  return (
    e &&
    e.version === 1 &&
    typeof e.actor === 'string' &&
    e.actor.length > 0 &&
    e.actor.length <= 200 &&
    e.source &&
    e.source.scope &&
    envs.includes(e.source.scope.environment) &&
    envs.includes(e.target) &&
    e.source.scope.environment !== e.target &&
    ['compare', 'promote'].includes(e.operation) &&
    typeof e.requestId === 'string' &&
    id.test(e.requestId) &&
    hash.test(e.source.digest) &&
    Number.isSafeInteger(e.issuedAt) &&
    Number.isSafeInteger(e.expiresAt) &&
    e.expiresAt - e.issuedAt === 30000 &&
    Number.isSafeInteger(e.expectedTarget) &&
    e.expectedTarget >= 0 &&
    (e.expectedPublished === null ||
      (Number.isSafeInteger(e.expectedPublished) && e.expectedPublished >= 1))
  );
}
export function issueRuntimeTicket(
  keys: Keys,
  actor: Actor,
  source: RuntimeSnapshot,
  input: {
    target: Environment;
    operation: Operation;
    requestId: string;
    expectedTarget: number;
    expectedPublished: number | null;
    expectedDigest?: string;
  },
  now = Date.now(),
): RuntimeTicket {
  if (!keys.privateKey) throw new ConfigError('Runtime source signing is not configured.', 503);
  if (
    source.scope.tenantId !== actor.tenantId ||
    source.scope.projectId !== actor.projectId ||
    source.scope.environment !== actor.environment ||
    !actor.permissions.includes('config:read')
  )
    return invalid();
  if (
    input.operation === 'promote' &&
    (!input.expectedDigest || source.digest !== input.expectedDigest)
  )
    throw new ConfigError('Source digest changed.', 409);
  const envelope: Envelope = {
    version: 1,
    actor: actor.actorId,
    source,
    target: input.target,
    operation: input.operation,
    requestId: input.requestId,
    issuedAt: now,
    expiresAt: now + 30000,
    expectedTarget: input.expectedTarget,
    expectedPublished: input.expectedPublished,
  };
  if (!shape(envelope)) return invalid();
  const raw = JSON.stringify(envelope);
  if (Buffer.byteLength(raw) > 85000)
    throw new ConfigError('Runtime snapshot exceeds transport budget.', 413);
  return {
    envelope,
    signature: sign(null, Buffer.from(raw), keys.privateKey).toString('base64url'),
  };
}
export function verifyRuntimeTicket(
  keys: Keys,
  actor: Actor,
  key: string,
  input: unknown,
  now = Date.now(),
): Envelope {
  const t = input as RuntimeTicket;
  if (
    !t ||
    typeof t !== 'object' ||
    Object.keys(t).length !== 2 ||
    typeof t.signature !== 'string' ||
    !/^[-_A-Za-z0-9]{86}$/.test(t.signature) ||
    !shape(t.envelope)
  )
    return invalid();
  const e = t.envelope,
    raw = JSON.stringify(e);
  if (
    Buffer.byteLength(raw) > 85000 ||
    e.issuedAt > now + 1000 ||
    e.expiresAt <= now ||
    e.actor !== actor.actorId ||
    e.target !== actor.environment ||
    e.source.key !== key ||
    e.source.scope.projectId !== actor.projectId ||
    e.source.scope.tenantId !== actor.tenantId
  )
    return invalid();
  const issuer = keys.publicKeys.get(e.source.scope.environment);
  if (!issuer || !verify(null, Buffer.from(raw), issuer, Buffer.from(t.signature, 'base64url')))
    return invalid();
  return e;
}
