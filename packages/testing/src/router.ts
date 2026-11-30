import { createMockFetch, jsonResponse, type MockHandler } from './fetch.js';
export interface MockRoute {
  method: string;
  path: string;
  handler: MockHandler;
}
/** Reject unmatched requests instead of accidentally reaching the network. */
export function createMockRouter(routes: readonly MockRoute[]) {
  return createMockFetch((request) => {
    const url = new URL(request.url);
    const route = routes.find(
      (candidate) =>
        candidate.method.toUpperCase() === request.method && candidate.path === url.pathname,
    );
    if (!route) return jsonResponse({ error: 'Unmatched mock route' }, { status: 404 });
    return route.handler(request);
  });
}
