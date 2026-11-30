'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface SaplingsSession {
  userId: string;
  tenantId: string;
  permissions: readonly string[];
}
export interface SaplingsContextValue {
  session: SaplingsSession | null;
  flags: Readonly<Record<string, boolean>>;
}
const Context = createContext<SaplingsContextValue | undefined>(undefined);
/** Supply verified application session state; this component does not authenticate requests. */
export function SaplingsProvider({
  value,
  children,
}: {
  value: SaplingsContextValue;
  children: ReactNode;
}) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSaplings(): SaplingsContextValue {
  const value = useContext(Context);
  if (!value) throw new Error('SaplingsProvider is missing');
  return value;
}
export function useSession() {
  return useSaplings().session;
}
export function usePermission(permission: string) {
  return useSession()?.permissions.includes(permission) ?? false;
}
export function useFeatureFlag(flag: string) {
  return useSaplings().flags[flag] === true;
}

export type AsyncState<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: unknown };
/** Loader owns validation and authentication; aborted and superseded results are ignored. */
export function useAsyncResource<T>(load: (signal: AbortSignal) => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    void Promise.resolve()
      .then(() => load(controller.signal))
      .then(
        (data) => {
          if (!controller.signal.aborted) setState({ status: 'ready', data });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setState({ status: 'error', error });
        },
      );
    return () => controller.abort();
  }, [load]);
  return state;
}
