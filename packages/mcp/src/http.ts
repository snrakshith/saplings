import { createServer, type Server } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { MAX_MESSAGE_BYTES } from './stdio.js';
import { protocolVersions, rpcError, type SaplingsMcpServer } from './server.js';

export interface HttpOptions {
  token: string;
  port?: number;
}

export async function serveHttp(server: SaplingsMcpServer, options: HttpOptions): Promise<Server> {
  const port = options.port ?? 8765;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid MCP port');
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(options.token))
    throw new Error('MCP HTTP requires a random token of at least 32 characters');
  const expected = Buffer.from('Bearer ' + options.token);
  let active = 0;
  const listener = createServer(async (req, res) => {
    const finish = (status: number, body?: unknown) => {
      if (res.destroyed || res.writableEnded) return;
      res.setHeader('Cache-Control', 'no-store');
      if (body === undefined) res.writeHead(status).end();
      else res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    };
    const address = listener.address();
    const boundPort = typeof address === 'object' && address ? address.port : port;
    if (req.headers.origin !== undefined || req.headers.host !== '127.0.0.1:' + boundPort) {
      finish(403);
      return;
    }
    const credential = Buffer.from(req.headers.authorization ?? '');
    if (credential.length !== expected.length || !timingSafeEqual(credential, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      finish(401);
      return;
    }
    if (req.url !== '/mcp') {
      finish(404);
      return;
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      finish(405);
      return;
    }
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      finish(415);
      return;
    }
    const version = req.headers['mcp-protocol-version'];
    if (version !== undefined && !protocolVersions.some((item) => item === version)) {
      finish(400, rpcError(null, -32600, 'Unsupported protocol version'));
      return;
    }
    if (active >= 16) {
      finish(503);
      return;
    }
    active++;
    try {
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const data of req) {
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
        size += chunk.length;
        if (size > MAX_MESSAGE_BYTES) {
          finish(413);
          return;
        }
        chunks.push(chunk);
      }
      let value: unknown;
      try {
        value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        finish(400, rpcError(null, -32700, 'Parse error'));
        return;
      }
      const response = await server.createSession(true, 'http').dispatch(value);
      finish(response ? 200 : 202, response);
    } catch {
      finish(400, rpcError(null, -32600, 'Invalid request'));
    } finally {
      active--;
    }
  });
  listener.requestTimeout = 15000;
  listener.headersTimeout = 5000;
  listener.keepAliveTimeout = 5000;
  listener.maxHeadersCount = 64;
  listener.maxConnections = 32;
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(port, '127.0.0.1', () => {
      listener.removeListener('error', reject);
      resolve();
    });
  });
  return listener;
}
