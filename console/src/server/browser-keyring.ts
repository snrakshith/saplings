import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export type Keyring = {
  active: string;
  keys: Readonly<Record<string, Uint8Array>>;
  legacy?: string;
};
const keyId = /^[A-Za-z0-9_-]{1,32}$/;
export function browserKeyring(input: Uint8Array | Keyring): Keyring {
  const ring =
    input instanceof Uint8Array
      ? { active: 'legacy', keys: { legacy: input }, legacy: 'legacy' }
      : input;
  if (
    !keyId.test(ring.active) ||
    !Object.hasOwn(ring.keys, ring.active) ||
    Object.keys(ring.keys).length > 16 ||
    Object.entries(ring.keys).some(
      ([id, key]) => !keyId.test(id) || !(key instanceof Uint8Array) || key.byteLength !== 32,
    ) ||
    (ring.legacy !== undefined && !Object.hasOwn(ring.keys, ring.legacy))
  )
    throw Error('Invalid browser encryption keyring.');
  return {
    active: ring.active,
    keys: Object.fromEntries(Object.entries(ring.keys).map(([id, key]) => [id, Buffer.from(key)])),
    legacy: ring.legacy,
  };
}
export function stateDigest(id: string) {
  return createHash('sha256').update(id).digest('hex');
}
const aad = (scope: string, kind: string, digest: string, expires: number, version?: string) =>
  Buffer.from(
    JSON.stringify(
      version ? [scope, kind, digest, expires, version] : [scope, kind, digest, expires],
    ),
  );
const checkedDigest = (digest: string) => {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid state digest');
  return digest;
};
export function sealState(
  ring: Keyring,
  scope: string,
  kind: string,
  id: string,
  expires: number,
  value: unknown,
) {
  return sealStateDigest(ring, scope, kind, stateDigest(id), expires, value);
}
/** Internal maintenance uses the stored hash, never a recovered cookie. */
export function sealStateDigest(
  ring: Keyring,
  scope: string,
  kind: string,
  digest: string,
  expires: number,
  value: unknown,
) {
  checkedDigest(digest);
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', ring.keys[ring.active]!, iv);
  cipher.setAAD(aad(scope, kind, digest, expires, ring.active));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return (
    'v1.' +
    ring.active +
    '.' +
    Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')
  );
}
export function openState<T>(
  ring: Keyring,
  scope: string,
  kind: string,
  id: string,
  expires: number,
  payload: string,
): T | undefined {
  return openStateDigest<T>(ring, scope, kind, stateDigest(id), expires, payload);
}
export function openStateDigest<T>(
  ring: Keyring,
  scope: string,
  kind: string,
  digest: string,
  expires: number,
  payload: string,
): T | undefined {
  try {
    checkedDigest(digest);
    const pieces = payload.split('.'),
      version = pieces.length === 3 && pieces[0] === 'v1' ? pieces[1] : undefined;
    if (pieces.length !== 1 && !version) return;
    const key = version ?? ring.legacy;
    if (!key || !Object.hasOwn(ring.keys, key)) return;
    const bytes = Buffer.from(version ? pieces[2]! : payload, 'base64url');
    if (bytes.length < 29) return;
    const decipher = createDecipheriv('aes-256-gcm', ring.keys[key]!, bytes.subarray(0, 12));
    decipher.setAAD(aad(scope, kind, digest, expires, version));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const value = JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'),
    );
    if (!value || typeof value !== 'object' || value.expires !== expires) return;
    return value as T;
  } catch {
    return undefined;
  }
}
