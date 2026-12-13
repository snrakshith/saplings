import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

interface Session { token: string; setToken: (value: string) => void }
const Context = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState('');
  const value = useMemo(() => ({ token, setToken }), [token]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error('Missing SAP session provider');
  return session;
}
