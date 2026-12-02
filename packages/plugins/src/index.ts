export interface PluginManifest {
  id: string;
  apiVersion: 1;
  permissions: readonly string[];
}

export interface PluginContext {
  tenantId: string;
  actorId: string;
}

export interface PluginDefinition {
  manifest: PluginManifest;
  execute(context: Readonly<PluginContext>, input: unknown): Promise<unknown>;
}

/** Registry for trusted, application-installed plugins. Not an untrusted code sandbox. */
export function createPluginRegistry(
  authorize: (
    context: PluginContext,
    plugin: string,
    permission: string,
  ) => boolean | Promise<boolean>,
) {
  const installed = new Map<string, PluginDefinition>();
  const disabled = new Set<string>();
  const versions = new Map<string, number>();
  const bump = (id: string) => versions.set(id, (versions.get(id) ?? 0) + 1);
  const valid = (id: string) => /^[a-z][a-z0-9.-]{0,127}$/.test(id);
  return {
    register(plugin: PluginDefinition) {
      const { id, apiVersion, permissions } = plugin.manifest;
      if (
        !valid(id) ||
        apiVersion !== 1 ||
        !Array.isArray(permissions) ||
        permissions.length > 64 ||
        permissions.some((permission) => !valid(permission)) ||
        new Set(permissions).size !== permissions.length ||
        installed.has(id)
      )
        throw new Error('Invalid or duplicate plugin');
      installed.set(id, {
        manifest: { id, apiVersion, permissions: [...permissions] },
        execute: plugin.execute,
      });
    },
    list() {
      return [...installed.values()]
        .map(({ manifest }) => ({
          ...manifest,
          permissions: [...manifest.permissions],
          enabled: !disabled.has(manifest.id),
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
    },
    setEnabled(id: string, enabled: boolean) {
      if (!installed.has(id)) throw new Error('Plugin unavailable');
      if (enabled === !disabled.has(id)) return;
      if (enabled) disabled.delete(id);
      else disabled.add(id);
      bump(id);
    },
    revoke(id: string) {
      disabled.delete(id);
      bump(id);
      return installed.delete(id);
    },
    async invoke(context: PluginContext, id: string, input: unknown) {
      const plugin = installed.get(id);
      if (!plugin || disabled.has(id) || !context.tenantId || !context.actorId)
        throw new Error('Plugin unavailable');
      const version = versions.get(id) ?? 0;
      const actor = Object.freeze({ ...context });
      // Every invocation requires a plugin-specific grant, including zero-permission plugins.
      for (const permission of ['invoke', ...plugin.manifest.permissions])
        if (!(await authorize(actor, id, permission))) throw new Error('Plugin access denied');
      if (installed.get(id) !== plugin || disabled.has(id) || (versions.get(id) ?? 0) !== version)
        throw new Error('Plugin revoked or disabled');
      return plugin.execute(actor, input);
    },
  };
}

export * from './signature.js';
