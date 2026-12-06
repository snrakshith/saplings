import { ConsoleError } from './api.js';

export interface CustomerOverview {
  preferences: { name: string; revision: number };
  nextCursor?: string;
  requests: { id: string; subject: string; status: string; createdAt: string }[];
}

/** One client per sign-in. Credentials and retry keys are never persisted. */
export function customerApi(token: string, transport: typeof fetch = fetch) {
  const pending = new Map<string, string>();
  return async function request<T>(path: string, body?: unknown, replayKey?: string): Promise<T> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const signature = path + ':' + payload;
    if (
      replayKey !== undefined &&
      (payload === undefined || !/^[A-Za-z0-9_-]{16,128}$/.test(replayKey))
    )
      throw new Error('Invalid replay key.');
    let key = replayKey ?? pending.get(signature);
    if (payload !== undefined && !key) {
      if (pending.size >= 100)
        throw new Error('Too many unresolved operations. Contact support before retrying.');
      key = crypto.randomUUID();
      pending.set(signature, key);
    }
    const response = await transport('/customer-api' + path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(key && { 'Idempotency-Key': key, 'Content-Type': 'application/json' }),
      },
      body: payload,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      if (!replayKey && response.status >= 400 && response.status < 500) pending.delete(signature);
      throw new ConsoleError(
        typeof detail.error === 'string' ? detail.error : 'Customer request failed.',
        response.status,
      );
    }
    const result = (await response.json()) as T;
    if (!replayKey) pending.delete(signature);
    return result;
  };
}
