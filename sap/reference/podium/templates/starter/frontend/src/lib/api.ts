import { useQuery } from '@tanstack/react-query';
import { createJsonClient } from '@saplings/uikit/utils/http';

export type Capability = { id: string; title: string; description: string };
export type CatalogEntry = { featureId: string; kind: string; actions: string[]; note: string };

export const request = createJsonClient();

export function post<T>(path: string, payload: unknown, headers: Record<string, string> = {}) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });
}

export function useStarterFetch<T>(path: string) {
  const query = useQuery({
    queryKey: ['starter', path],
    queryFn: ({ signal }) => request<T>(path, { signal }),
    retry: false,
  });
  return {
    data: query.data,
    isPending: query.isPending,
    error: query.error instanceof Error ? query.error.message : undefined,
  };
}
