import { useSyncExternalStore } from 'react';
import type { AuthAdapter, CookieSessionTransport } from './auth-types.js';
import type { createAuthController } from './auth.js';
export function createCookieSessionAdapter<S extends { signedIn: boolean }, C>(
  transport: CookieSessionTransport<S, C>,
): AuthAdapter<S, C> {
  return {
    async current(signal) {
      const session = await transport.read(signal);
      return session.signedIn ? session : null;
    },
    async signIn(input, signal) {
      await transport.change(input, signal);
      const session = await transport.read(signal);
      if (!session.signedIn) throw new Error('Server session unavailable after sign-in');
      return session;
    },
    signOut: (signal) => transport.change({ logout: true }, signal),
  };
}

export function useAuthState<S, C>(controller: ReturnType<typeof createAuthController<S, C>>) {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}
