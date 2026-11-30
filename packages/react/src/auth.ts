export type AuthState<S> =
  | { status: 'loading'; session: null }
  | { status: 'authenticated'; session: S }
  | { status: 'anonymous'; session: null }
  | { status: 'error'; session: null; error: unknown };

export interface AuthAdapter<S, Credentials> {
  current(signal: AbortSignal): Promise<S | null>;
  signIn(credentials: Credentials, signal: AbortSignal): Promise<S>;
  signOut(signal: AbortSignal): Promise<void>;
}

/** The application adapter owns secure cookies, CSRF, refresh, and server verification. */
export function createAuthController<S, Credentials>(adapter: AuthAdapter<S, Credentials>) {
  let state: AuthState<S> = { status: 'anonymous', session: null };
  let active: AbortController | undefined;
  let generation = 0;
  const listeners = new Set<() => void>();
  function publish(next: AuthState<S>) {
    state = next;
    for (const listener of [...listeners]) listener();
  }
  async function run<T>(
    action: (signal: AbortSignal) => Promise<T>,
    toState: (value: T) => AuthState<S>,
  ) {
    active?.abort();
    const current = new AbortController();
    active = current;
    const id = ++generation;
    publish({ status: 'loading', session: null });
    try {
      const value = await action(current.signal);
      if (generation === id && !current.signal.aborted) publish(toState(value));
      return value;
    } catch (error) {
      if (generation === id && !current.signal.aborted)
        publish({ status: 'error', session: null, error });
      throw error;
    } finally {
      if (generation === id) active = undefined;
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh: () =>
      run(
        (signal) => adapter.current(signal),
        (session) =>
          session === null
            ? { status: 'anonymous', session: null }
            : { status: 'authenticated', session },
      ),
    signIn: (credentials: Credentials) =>
      run(
        (signal) => adapter.signIn(credentials, signal),
        (session) => ({ status: 'authenticated', session }),
      ),
    signOut: () =>
      run(
        (signal) => adapter.signOut(signal),
        () => ({ status: 'anonymous', session: null }),
      ),
    dispose() {
      generation++;
      active?.abort();
      active = undefined;
      listeners.clear();
      state = { status: 'anonymous', session: null };
    },
  };
}
