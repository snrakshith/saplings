import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createMinerClient } from '@saplings/miner/browser';
import { post, request } from '../lib/api.js';
import type { Session } from '../features/auth/SessionFields.js';
import { setTelemetryConsent } from './telemetry-consent.js';
import { advanceSessionGeneration } from './session-generation.js';

type Login = { login: string; password: string } | { token: string };
const key = ['starter', '/api/starter/session'] as const;
function useSessionState() {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => request<Session>('/api/starter/session', { signal }),
    retry: false,
    staleTime: 10000,
  });
  async function updateSession(input: Record<string, unknown>) {
    await post('/api/starter/session', input);
    advanceSessionGeneration();
    await cache.cancelQueries({ queryKey: ['starter'] });
    // Fail closed and clear cached data before re-reading an identity after a session change.
    setTelemetryConsent(false);
    cache.setQueryData<Session>(key, (previous) =>
      previous
        ? {
            ...previous,
            signedIn: false,
            consent: false,
            canReadActivity: false,
            canOperate: false,
          }
        : previous,
    );
    await cache.resetQueries({
      predicate: (entry) =>
        entry.queryKey[0] === 'starter' && entry.queryKey[1] !== '/api/starter/session',
    });
    const next = await request<Session>('/api/starter/session');
    setTelemetryConsent(next.consent);
    cache.setQueryData(key, next);
    return next;
  }
  const login = useMutation({
    mutationFn: async (input: Login) => {
      const next = await updateSession(input);
      if (next.consent) await createMinerClient().identify();
      return next;
    },
  });
  const logout = useMutation({ mutationFn: () => updateSession({ logout: true }) });
  const consent = useMutation({
    mutationFn: async (enabled: boolean) => {
      await post('/api/miner/consent', { enabled });
      setTelemetryConsent(enabled);
      cache.setQueryData<Session>(key, (previous) =>
        previous ? { ...previous, consent: enabled } : previous,
      );
    },
  });
  return {
    session: query.data,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : undefined,
    signIn: login.mutateAsync,
    signOut: logout.mutateAsync,
    setConsent: consent.mutateAsync,
  };
}
type SessionState = ReturnType<typeof useSessionState>;
const SessionContext = createContext<SessionState | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const state = useSessionState();
  const value = useMemo(() => state, [state]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession requires SessionProvider');
  return session;
}
