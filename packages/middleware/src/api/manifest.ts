import type { Middleware } from '../core/contracts.js';
import { requestRoute } from '../telemetry/request-logger.js';

export interface RouteContract {
  readonly method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
  readonly path: string;
  readonly operationId: string;
  /** Existing OpenAPI operation metadata; the caller owns schemas and security declarations. */
  readonly operation: Readonly<Record<string, unknown>>;
}
function normalized(route: RouteContract) {
  if (
    !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(route.method) ||
    route.path.length > 200 ||
    !/^\/(?:[A-Za-z0-9._~-]+|:[A-Za-z][A-Za-z0-9_]*)?(?:\/(?:[A-Za-z0-9._~-]+|:[A-Za-z][A-Za-z0-9_]*))*$/.test(
      route.path,
    ) ||
    !/^[A-Za-z][A-Za-z0-9_.-]{0,119}$/.test(route.operationId) ||
    !route.operation ||
    typeof route.operation !== 'object' ||
    Array.isArray(route.operation) ||
    !route.operation.responses ||
    (route.operation.operationId !== undefined && route.operation.operationId !== route.operationId)
  )
    throw new TypeError('Invalid route contract');
  return route.path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{$1}');
}
/** Use the same declaration at router registration and in the host's existing OpenAPI generator. */
export function declaredRoute(route: RouteContract): Middleware {
  normalized(route);
  return requestRoute(route.path);
}
export function routeOpenApiPaths(routes: readonly RouteContract[]) {
  const paths: Record<string, Record<string, unknown>> = Object.create(null);
  const ids = new Set<string>(),
    routesSeen = new Set<string>();
  for (const route of routes) {
    const path = normalized(route);
    const shape = route.method + ' ' + path.replace(/\{[^}]+\}/g, '{}');
    if (ids.has(route.operationId) || routesSeen.has(shape))
      throw new TypeError('Duplicate route contract');
    ids.add(route.operationId);
    routesSeen.add(shape);
    (paths[path] ??= Object.create(null))[route.method.toLowerCase()] = {
      ...structuredClone(route.operation),
      operationId: route.operationId,
    };
  }
  return paths;
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ':' + stable(v))
        .join(',') +
      '}'
    );
  return JSON.stringify(value) ?? 'null';
}
export function assertRouteContractParity(
  routes: readonly RouteContract[],
  paths: Record<string, unknown>,
) {
  if (stable(routeOpenApiPaths(routes)) !== stable(paths))
    throw new Error('Route/OpenAPI contract drift');
}
