function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
export async function sendReadWithRetry(
  send: typeof fetch,
  url: URL,
  init: RequestInit & { signal: AbortSignal },
  retries: number,
) {
  for (let attempt = 0; ; attempt++) {
    const response = await send(url, init);
    if (
      init.method !== 'GET' ||
      attempt >= retries ||
      ![429, 502, 503, 504].includes(response.status)
    )
      return response;
    const retryAfter = response.headers.get('retry-after');
    const requested =
      retryAfter === null
        ? NaN
        : /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : Date.parse(retryAfter) - Date.now();
    if (requested > 300000) return response;
    const wait = Number.isFinite(requested) ? Math.max(0, requested) : 100 * 2 ** attempt;
    await response.body?.cancel();
    await delay(wait, init.signal);
  }
}
