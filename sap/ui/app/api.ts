import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from './session.tsx';
import type { ApiErrorBody } from '../../shared/contracts.ts';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export async function apiRequest<T>(path: string, token: string, signal: AbortSignal, body?: unknown): Promise<T> {
  if (!/^\/[a-z]/.test(path) || path.startsWith('//')) throw new Error('Invalid API path');
  const response = await fetch('/api' + path, {
    signal, credentials: 'same-origin', cache: 'no-store',
    headers: { Authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
  });
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const failure = data as ApiErrorBody | null;
    throw new ApiError(response.status, response.status === 401 ? 'Session expired or invalid. Sign in again.' : failure?.error ?? 'Request failed');
  }
  return data as T;
}
export function useApi() {
  const { token } = useSession();
  const controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setBusy(false); setError(''); return () => controller.current?.abort(); }, [token]);
  const run = useCallback(async <T,>(path: string, body?: unknown): Promise<T | undefined> => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true); setError('');
    try {
      const result = await apiRequest<T>(path, token, current.signal, body);
      return current.signal.aborted ? undefined : result;
    } catch (failure) {
      if (!current.signal.aborted) setError(failure instanceof Error ? failure.message : 'Request failed');
      return undefined;
    } finally {
      if (controller.current === current && !current.signal.aborted) setBusy(false);
    }
  }, [token]);
  return { run, busy, error };
}
