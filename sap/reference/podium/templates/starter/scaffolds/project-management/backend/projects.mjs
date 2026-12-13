// Pass a server-verified actor and configured Saplings SDK; never trust tenant headers.
export function projectService(sdk) {
  return {
    async list(actor) {
      await sdk.authorize(actor, 'projects:read');
      return sdk.projects.list(actor, { limit: 100 });
    },
    async create(actor, input, idempotencyKey) {
      await sdk.authorize(actor, 'projects:write');
      const name = typeof input?.name === 'string' ? input.name.trim() : '';
      if (!name || name.length > 120) throw new Error('Invalid project name');
      return sdk.projects.create(actor, { name }, idempotencyKey);
    },
    async read(actor, id) {
      await sdk.authorize(actor, 'projects:read');
      return sdk.projects.get(actor, id);
    },
  };
}
