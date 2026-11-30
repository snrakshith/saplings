'use client';
import { createContext, useContext, type ReactNode } from 'react';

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
