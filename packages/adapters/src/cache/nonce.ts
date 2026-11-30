import { createHash } from 'node:crypto';

export interface RedisNonceClient {
  set(key: string, value: string, options: { NX: true; EXAT: number }): Promise<unknown>;
}

/** Use a shared non-evicting security store, not a disposable application cache. */
export function createRedisNonceClaim(
  client: RedisNonceClient,
  namespace: string,
): (nonce: string, expiresAt: number) => Promise<boolean> {
  if (!namespace || namespace.length > 512) throw new Error('Invalid nonce namespace');
  const prefix = 'saplings:assertion:' + createHash('sha256').update(namespace).digest('hex') + ':';
  return async (nonce, expiresAt) => {
    const now = Math.floor(Date.now() / 1000);
    if (
      !/^[A-Za-z0-9_-]{1,128}$/.test(nonce) ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= now ||
      expiresAt > now + 60
    )
      return false;
    const result = await client.set(prefix + nonce, '1', {
      NX: true,
      EXAT: expiresAt + 60,
    });
    if (result === 'OK') return true;
    if (result === null) return false;
    throw new Error('Unexpected nonce store response');
  };
}
