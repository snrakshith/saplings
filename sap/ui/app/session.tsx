import { createContext, useContext, useMemo, useState, useRef } from 'react';
import type { ReactNode } from 'react';
import type { SessionView, Principal } from '../../shared/identity.ts';

interface Session { token: string; principal: Principal | null; login: (tenantId: string, email: string, password: string) => Promise<void>; logout: () => Promise<void>; completeOidc: (code: string, state: string, proof: string) => Promise<void> }
const Context = createContext<Session | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionView | null>(null);
  const generation = useRef(0);
  const value = useMemo<Session>(() => ({
    token: session?.token ?? '', principal: session?.principal ?? null,
    async login(tenantId, email, password) {
      const current = ++generation.current;
      const response = await fetch('/api/identity/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId, email, password }) });
      if (!response.ok) throw new Error('Sign-in failed.');
      const next = await response.json() as SessionView;
      if (current === generation.current) setSession(next);
    },
    async completeOidc(code, state, browserProof) {
      const current = ++generation.current;
      const response = await fetch('/api/identity/oidc/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, state, browserProof }) });
      if (!response.ok) throw new Error('SSO sign-in failed. Start again.');
      const next = await response.json() as SessionView;
      if (current === generation.current) setSession(next);
    },
    async logout() {
      ++generation.current;
      if (!session) return;
      const response = await fetch('/api/identity/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + session.token } });
      if (!response.ok && response.status !== 401) throw new Error('Sign-out failed. Try again.');
      setSession(null);
    },
  }), [session]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession(): Session {
  const session = useContext(Context);
  if (!session) throw new Error('Missing SAP session provider');
  return session;
}
