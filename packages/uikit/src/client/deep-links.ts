/** A deep link can select an allowlisted route; it never establishes a session or authorizes mutations. */
export function createDeepLinkResolver<T extends string>(options: {
  origin: string;
  routes: Readonly<Record<string, { route: T; requiresSession?: boolean }>>;
}) {
  const base = new URL(options.origin);
  if (
    base.protocol !== 'https:' ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash
  )
    throw new Error('Deep-link origin must be HTTPS');
  const routes = new Map(Object.entries(options.routes));
  for (const path of routes.keys())
    if (!/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(path)) throw new Error('Invalid route path');

  return (value: string, authenticated: boolean): T | undefined => {
    if (typeof value !== 'string' || value.length > 1024) return undefined;
    // Exact canonical form avoids encoded traversal, aliases, credentials and query injection.
    if (!value.startsWith(base.origin + '/')) return undefined;
    const path = value.slice(base.origin.length);
    const entry = routes.get(path);
    if (!entry || (entry.requiresSession && !authenticated)) return undefined;
    return entry.route;
  };
}
