import {
  createBoundTenantRuntime,
  checkedTarget,
  type TenantRuntimeTransport,
} from './runtime-tenant-bound.js';
import type { TenantRuntimeTarget } from './runtime-tenant.js';
import { InputError } from './input.js';

type Binding = { target: TenantRuntimeTarget; origin: string; credentialEnv: string };
const key = (t: TenantRuntimeTarget) => JSON.stringify([t.projectId, t.tenantId, t.environment]);
const limit = 256 * 1024;
/** Trusted host configuration only. The runtime endpoint must implement the scope envelope and
 * atomically enforce tenant identity and revision, including uniqueness during provisioning.
 * A status read must be authoritative: null means no committed or still-in-flight provisioning.
 */
export function createHostTenantRuntime(
  config: unknown,
  secret: (name: string) => string | undefined,
  fetcher: typeof fetch = fetch,
  timeoutMs = 5000,
) {
  if (!Array.isArray(config) || config.length > 1000)
    throw new InputError('Invalid runtime bindings.');
  const registry = new Map<string, { origin: URL; credential: string }>();
  const targets: TenantRuntimeTarget[] = [];
  for (const item of config) {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).sort().join(',') !== 'credentialEnv,origin,target'
    )
      throw new InputError('Invalid runtime binding.');
    const b = item as Binding,
      target = checkedTarget(b.target);
    if (
      typeof b.origin !== 'string' ||
      typeof b.credentialEnv !== 'string' ||
      !/^SAPLINGS_RUNTIME_[A-Z0-9_]{1,80}$/.test(b.credentialEnv)
    )
      throw new InputError('Invalid runtime binding.');
    let origin: URL;
    try {
      origin = new URL(b.origin);
    } catch {
      throw new InputError('Invalid runtime origin.');
    }
    if (
      (origin.protocol !== 'https:' &&
        !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw new InputError('Invalid runtime origin.');
    const credential = secret(b.credentialEnv);
    if (!credential || !/^\S{24,8192}$/.test(credential) || registry.has(key(target)))
      throw new InputError('Invalid or duplicate runtime binding.');
    registry.set(key(target), { origin, credential });
    targets.push(target);
  }
  const transport: TenantRuntimeTransport = async (target, actor, request, signal) => {
    const binding = registry.get(key(target));
    if (!binding) throw new InputError('Runtime target not configured.', 404);
    try {
      const response = await fetcher(new URL('/api/runtime/tenant-lifecycle', binding.origin), {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          authorization: 'Bearer ' + binding.credential,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ target, actor, request }),
      });
      if (response.status === 409)
        throw new InputError('Runtime state changed; refresh before retry.', 409);
      if (
        !response.ok ||
        !response.headers.get('content-type')?.toLowerCase().startsWith('application/json') ||
        !response.body
      )
        throw new InputError('Runtime provider rejected request.', 502);
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const item = await reader.read();
          if (item.done) break;
          size += item.value.length;
          if (size > limit) {
            await reader.cancel();
            throw new InputError('Runtime response exceeds limit.', 502);
          }
          chunks.push(item.value);
        }
      } finally {
        reader.releaseLock();
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    } catch (error) {
      if (error instanceof InputError) throw error;
      throw new InputError(
        'Runtime outcome unknown; refresh status before retry.',
        signal.aborted ? 504 : 502,
      );
    }
  };
  return createBoundTenantRuntime(targets, transport, timeoutMs);
}
