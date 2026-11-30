import type { Readable, Writable } from 'node:stream';
import { once } from 'node:events';
import { rpcError, type SaplingsMcpServer } from './server.js';

export const MAX_MESSAGE_BYTES = 256 * 1024;

export async function serveStdio(
  server: SaplingsMcpServer,
  input: Readable = process.stdin,
  output: Writable = process.stdout,
) {
  const session = server.createSession();
  let chunks: Buffer[] = [];
  let size = 0;
  let discarded = false;
  async function respond() {
    let response;
    if (discarded) response = rpcError(null, -32600, 'Message too large');
    else {
      const line = Buffer.concat(chunks, size).toString('utf8').trim();
      if (!line) return;
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        response = rpcError(null, -32700, 'Parse error');
      }
      if (!response) response = await session.dispatch(value);
    }
    if (response && !output.write(JSON.stringify(response) + '\n')) await once(output, 'drain');
  }
  function append(chunk: Buffer) {
    if (discarded) return;
    size += chunk.length;
    if (size > MAX_MESSAGE_BYTES) {
      chunks = [];
      discarded = true;
    } else if (chunk.length) chunks.push(chunk);
  }
  for await (const data of input) {
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
    let start = 0;
    for (let end = chunk.indexOf(10); end !== -1; end = chunk.indexOf(10, start)) {
      append(chunk.subarray(start, end));
      await respond();
      chunks = [];
      size = 0;
      discarded = false;
      start = end + 1;
    }
    append(chunk.subarray(start));
  }
  if (size || discarded) await respond();
}
