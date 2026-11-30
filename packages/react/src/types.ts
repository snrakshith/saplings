export type AsyncState<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: unknown };

export interface SaplingsSession {
  userId: string;
  tenantId: string;
  permissions: readonly string[];
}

export interface SaplingsContextValue {
  session: SaplingsSession | null;
  flags: Readonly<Record<string, boolean>>;
}
