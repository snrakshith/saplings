import type { MockAuthOptions } from './auth-types.js';
/** Local deterministic identity fixture; never connect this fixture to a production route. */
export function createMockAuthAdapter<Session, Credentials>(
  options: MockAuthOptions<Session, Credentials>,
) {
  let session: Session | null = null;
  const check = (signal: AbortSignal) => {
    if (signal.aborted) throw signal.reason;
  };
  return {
    async current(signal: AbortSignal) {
      check(signal);
      return structuredClone(session);
    },
    async signIn(credentials: Credentials, signal: AbortSignal) {
      check(signal);
      const result = await options.authenticate(credentials);
      check(signal);
      if (result === null) throw new Error('Invalid mock credentials');
      session = structuredClone(result);
      return structuredClone(result);
    },
    async signOut(signal: AbortSignal) {
      check(signal);
      session = null;
    },
  };
}
