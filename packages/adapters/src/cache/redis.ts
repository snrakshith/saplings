/** Compatible with node-redis and Valkey clients exposing get/set/del. */
export interface RedisCacheClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options: { PX: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
}
export interface CacheEntry {
  expiresAt: number;
  body: unknown;
}
/** Shared cache compatible with @saplings/middleware's publicJsonCache. */
export class RedisCache {
  constructor(
    private readonly client: RedisCacheClient,
    private readonly prefix = 'saplings:cache:',
  ) {
    if (!prefix || prefix.length > 200) throw new Error('Invalid cache prefix');
  }
  private key(key: string) {
    if (!key || key.length > 512) throw new Error('Invalid cache key');
    return this.prefix + key;
  }
  async get(key: string): Promise<CacheEntry | undefined> {
    const raw = await this.client.get(this.key(key));
    if (raw === null || new TextEncoder().encode(raw).byteLength > 131072) return undefined;
    try {
      const value: unknown = JSON.parse(raw);
      if (
        !value ||
        typeof value !== 'object' ||
        !('expiresAt' in value) ||
        !('body' in value) ||
        typeof value.expiresAt !== 'number' ||
        !Number.isFinite(value.expiresAt) ||
        value.expiresAt <= Date.now()
      )
        return undefined;
      return value as CacheEntry;
    } catch {
      return undefined;
    }
  }
  async set(key: string, value: CacheEntry): Promise<void> {
    const ttl = Math.ceil(value.expiresAt - Date.now());
    if (!Number.isSafeInteger(ttl) || ttl < 1 || ttl > 86400000)
      throw new Error('Invalid cache expiry');
    const raw = JSON.stringify(value);
    if (raw === undefined || new TextEncoder().encode(raw).byteLength > 131072)
      throw new Error('Invalid cache value');
    await this.client.set(this.key(key), raw, { PX: ttl });
  }
  async delete(key: string): Promise<void> {
    await this.client.del(this.key(key));
  }
}
