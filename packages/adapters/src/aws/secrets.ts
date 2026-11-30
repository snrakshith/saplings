export interface SecretsManagerTransport {
  getSecretValue(input: { SecretId: string; VersionStage: 'AWSCURRENT' }): Promise<{
    SecretString?: string;
    SecretBinary?: Uint8Array;
  }>;
}

/** An application-owned allowlist maps logical names to trusted secret identifiers. */
export function createSecretResolver(
  client: SecretsManagerTransport,
  names: Readonly<Record<string, string>>,
  maxBytes = 65536,
) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 65536)
    throw new Error('Invalid secret byte limit');
  const allowed = new Map(Object.entries(names));
  if (
    [...allowed].some(
      ([name, id]) => !/^[A-Za-z0-9_.-]{1,128}$/.test(name) || !id || id.length > 2048,
    )
  )
    throw new Error('Invalid secret allowlist');
  return {
    async read(name: string): Promise<Uint8Array> {
      const id = allowed.get(name);
      if (!id) throw new Error('Secret unavailable');
      const result = await client.getSecretValue({ SecretId: id, VersionStage: 'AWSCURRENT' });
      const value =
        typeof result.SecretString === 'string'
          ? new TextEncoder().encode(result.SecretString)
          : result.SecretBinary;
      if (!(value instanceof Uint8Array) || value.byteLength > maxBytes)
        throw new Error('Invalid secret response');
      return new Uint8Array(value);
    },
  };
}
