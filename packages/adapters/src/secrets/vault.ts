import { createHttp, credential, json, record, type HttpOptions } from '../internal/http.js';

/** KV v2 read-only adapter: explicit logical-name mapping, no arbitrary caller-supplied paths. */
export function createVaultSecrets(
  options: HttpOptions & {
    origin: string;
    mount: string;
    token: () => string | Promise<string>;
    secrets: Readonly<Record<string, { path: string; field: string }>>;
  },
) {
  const origin = new URL(options.origin);
  const segment = (value: string) => /^[A-Za-z0-9_-]{1,128}$/.test(value);
  if (
    origin.protocol !== 'https:' ||
    origin.origin !== options.origin ||
    !segment(options.mount)
  )
    throw new Error('Invalid Vault origin or mount');
  const mount = options.mount;
  const allowed = new Map(
    Object.entries(options.secrets).map(([name, mapping]) => {
      if (
        !segment(name) ||
        !segment(mapping.field) ||
        mapping.path.length > 512 ||
        !mapping.path.split('/').every(segment)
      )
        throw new Error('Invalid Vault secret mapping');
      return [name, { ...mapping }] as const;
    }),
  );
  const request = createHttp(options);
  return {
    async read(name: string, signal?: AbortSignal): Promise<string> {
      const mapping = allowed.get(name);
      if (!mapping) throw new Error('Unknown secret name');
      const response = await request(
        origin.origin + '/v1/' + mount + '/data/' + mapping.path,
        { headers: { 'x-vault-token': credential(await options.token()) } },
        signal,
      );
      const data = record(record((await json(response)).data).data);
      const value = Object.hasOwn(data, mapping.field) ? data[mapping.field] : undefined;
      if (typeof value !== 'string' || !value || value.length > 65536)
        throw new Error('Vault secret field unavailable');
      return value;
    },
  };
}
