import { createMockRouter } from './router.js';
import { jsonResponse } from './fetch.js';
import type { SessionFixture } from './types.js';

/** One fixture represents a single browser session. Supply synthetic credentials only. */
export function createSessionFixture<S extends { signedIn: boolean }>(options: SessionFixture<S>) {
  let session: S | undefined;
  const path = '/api/starter/session';
  return createMockRouter([
    { method: 'GET', path, handler: () => jsonResponse(session ?? options.anonymous) },
    {
      method: 'POST',
      path,
      async handler(req) {
        const input: unknown = JSON.parse(req.body);
        if (input && typeof input === 'object' && 'logout' in input && input.logout === true) {
          session = undefined;
          return jsonResponse({ signedIn: false });
        }
        const user = await options.authenticate(input);
        if (!user?.signedIn) return jsonResponse({}, { status: 401 });
        session = structuredClone(user);
        return jsonResponse({ signedIn: true });
      },
    },
  ]);
}
