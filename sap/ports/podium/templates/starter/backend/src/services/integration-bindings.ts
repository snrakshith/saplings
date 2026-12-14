import { managementInventory, type ActorContext, type SaplingSDK } from '@saplings/sdk';
import { RequestError } from './auth.js';

const providers = ['storage', 'mail', 'ses', 'sns', 'valkey', 'database'];
const slug = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
type Binding = {
  provider: string;
  adapter: string;
  compatibleAdapters: string[];
  dependencies: string[];
};
/** Only the application host can declare its actual adapter and dependency bindings. */
export function integrationBindings(input: unknown = []) {
  if (!Array.isArray(input) || input.length > providers.length)
    throw Error('Invalid integration host bindings.');
  const byProvider = new Map<string, Binding>();
  for (const b of input) {
    if (
      !b ||
      typeof b !== 'object' ||
      Object.keys(b).length !== 4 ||
      !providers.includes(b.provider) ||
      byProvider.has(b.provider) ||
      !slug(b.adapter) ||
      !Array.isArray(b.compatibleAdapters) ||
      b.compatibleAdapters.length > 50 ||
      b.compatibleAdapters.some((v: unknown) => !slug(v)) ||
      new Set(b.compatibleAdapters).size !== b.compatibleAdapters.length ||
      !Array.isArray(b.dependencies) ||
      b.dependencies.length > 100 ||
      b.dependencies.some(
        (v: unknown) => typeof v !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v),
      ) ||
      new Set(b.dependencies).size !== b.dependencies.length
    )
      throw Error('Invalid integration host binding.');
    byProvider.set(b.provider, {
      provider: b.provider,
      adapter: b.adapter,
      compatibleAdapters: [...b.compatibleAdapters],
      dependencies: [...b.dependencies],
    });
  }
  function inventory() {
    return [...byProvider.values()].map((row) => structuredClone(row));
  }
  async function preview(
    sdk: SaplingSDK,
    ctx: ActorContext,
    current: unknown,
    replacement: unknown,
  ) {
    if (!slug(current) || !slug(replacement) || current === replacement)
      throw new RequestError('Invalid adapter replacement.');
    const bindings = inventory(),
      matched = bindings.filter((b) => b.adapter === current);
    if (!matched.length) throw new RequestError('Current adapter is not bound by the host.', 409);
    if (matched.some((b) => !b.compatibleAdapters.includes(replacement)))
      throw new RequestError('Replacement is not compatible with all current host bindings.', 409);
    const affected: Record<string, unknown>[] = [],
      unresolved: Record<string, unknown>[] = [];
    const cursors = new Set<string>(),
      seen = new Set<string>();
    let after: string | undefined,
      complete = false,
      scanned = 0;
    for (let page = 0; page < 100; page++) {
      const rows = await managementInventory(sdk, ctx, 'integration-inventory', {
        limit: 100,
        after,
      });
      for (const item of rows.items) {
        const row: Record<string, unknown> = item;
        if (typeof row.id !== 'string' || seen.has(row.id))
          throw new RequestError('Integration inventory changed; retry preview.', 409);
        seen.add(row.id);
        scanned++;
        const b = bindings.find((binding) => binding.provider === row.provider);
        if (!b) unresolved.push({ id: row.id, name: row.name, provider: row.provider });
        else if (b.adapter === current)
          affected.push({
            id: row.id,
            name: row.name,
            provider: row.provider,
            revision: row.revision,
            dependencies: b.dependencies,
          });
      }
      if (!rows.next) {
        complete = true;
        break;
      }
      if (cursors.has(rows.next))
        throw new RequestError('Integration pagination did not advance.', 409);
      cursors.add(rows.next);
      after = rows.next;
    }
    return {
      current,
      replacement,
      scanned,
      complete: complete && unresolved.length === 0,
      inventoryComplete: complete,
      affected,
      unresolved,
      hostDependencies: [...new Set(matched.flatMap((b) => b.dependencies))].sort(),
      providerBindings: matched,
      readOnly: true,
      consistency: 'observed-pages',
      liveConnectivityVerified: false,
    };
  }
  return { inventory, preview };
}
