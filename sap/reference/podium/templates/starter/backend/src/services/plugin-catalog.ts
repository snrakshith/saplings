/** Trusted host deployment configuration, not user-uploaded executable code. */
export function configuredPluginCatalog(raw = process.env.SAPLINGS_STARTER_PLUGIN_CATALOG) {
  if (!raw) return {};
  const input: unknown = JSON.parse(raw);
  if (!Array.isArray(input) || input.length > 100) throw Error('Invalid plugin catalog.');
  const result: Record<string, { version: string; description: string }> = Object.create(null);
  for (const item of input) {
    if (
      !item ||
      typeof item !== 'object' ||
      Object.keys(item).length !== 3 ||
      typeof item.id !== 'string' ||
      !/^[a-z][a-z0-9.-]{0,127}$/.test(item.id) ||
      typeof item.version !== 'string' ||
      !/^[0-9A-Za-z.+-]{1,80}$/.test(item.version) ||
      typeof item.description !== 'string' ||
      item.description.length > 300 ||
      Object.hasOwn(result, item.id)
    )
      throw Error('Invalid plugin catalog entry.');
    result[item.id] = { version: item.version, description: item.description };
  }
  return result;
}
