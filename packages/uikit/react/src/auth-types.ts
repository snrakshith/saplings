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
export interface CookieSessionTransport<S extends { signedIn: boolean }, C> {
  read(signal: AbortSignal): Promise<S>;
  change(input: C | { logout: true }, signal: AbortSignal): Promise<void>;
}
