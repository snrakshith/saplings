/** Fixed host-configured HTTPS endpoint, no redirects or credentials in browser payloads. */
export function hostJson(endpoint: string, token: string, send = fetch) {
  const url = new URL(endpoint);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    typeof token !== 'string' ||
    !/^\S{32,4096}$/.test(token)
  )
    throw Error('Invalid host provider configuration');
  return async (payload: unknown, signal: AbortSignal = AbortSignal.timeout(5000)) => {
    const body = JSON.stringify(payload);
    if (Buffer.byteLength(body) > 16384) throw Error('Provider request too large');
    const response = await send(url, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body,
    });
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('application/json')
    ) {
      await response.body?.cancel();
      throw Error('Host provider unavailable');
    }
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 262144) {
          await reader.cancel();
          throw Error('Provider response too large');
        }
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  };
}
