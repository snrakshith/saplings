export interface MockAuthOptions<Session, Credentials> {
  authenticate(credentials: Credentials): Session | null | Promise<Session | null>;
}
