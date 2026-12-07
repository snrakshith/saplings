import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { openNativeStorageBroker } from './native-broker.mjs';
import { pathToFileURL } from 'node:url';
import { statSync } from 'node:fs';

const maxObject = 10 * 1024 * 1024;
async function body(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Object.assign(Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
/** Loopback HTTP behind trusted TLS proxy. Capability URLs are bearer credentials;
 * never log them. No CORS or credential forwarding enabled by default. */
export function createNativeBrokerServer(broker, controlToken) {
  if (typeof controlToken !== 'string' || !/^[A-Za-z0-9._~-]{32,256}$/.test(controlToken))
    throw Error('Random broker token required');
  const expected = Buffer.from('Bearer ' + controlToken);
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    try {
      const path = req.url ?? '';
      if (path === '/governed' && req.method === 'POST') {
        const actual = Buffer.from(req.headers.authorization ?? '');
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
          res.writeHead(401).end();
          return;
        }
        if (req.headers['content-type'] !== 'application/json') {
          res.writeHead(415).end();
          return;
        }
        const input = JSON.parse((await body(req, 16384)).toString('utf8'));
        const output = JSON.stringify(broker.control(input));
        if (Buffer.byteLength(output) > 32768) throw Error('Response exceeds bound');
        res.writeHead(200, { 'content-type': 'application/json' }).end(output);
        return;
      }
      const match = /^\/storage\/([\w-]+\.[\w-]+)$/.exec(path);
      if (!match || path.length > 4105) {
        res.writeHead(404).end();
        return;
      }
      // Reject application authorization headers on capability endpoints.
      if (req.headers.authorization || req.headers.cookie) {
        res.writeHead(400).end();
        return;
      }
      if (req.method === 'PUT') {
        const length = Number(req.headers['content-length']);
        if (
          !Number.isSafeInteger(length) ||
          length < 1 ||
          length > maxObject ||
          req.headers['if-none-match'] !== '*'
        ) {
          res.writeHead(400).end();
          return;
        }
        const bytes = await body(req, maxObject);
        if (bytes.length !== length)
          throw Object.assign(Error('Body length mismatch'), { status: 400 });
        const result = broker.upload(
          match[1],
          bytes,
          req.headers['content-type'],
          req.headers['if-none-match'],
        );
        res.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify(result));
        return;
      }
      if (req.method === 'GET') {
        const result = broker.download(match[1]);
        res
          .writeHead(200, {
            'content-type': result.contentType,
            'content-length': result.bytes,
            'content-disposition': 'attachment',
            'content-security-policy': "default-src 'none'; sandbox",
          })
          .end(result.data);
        return;
      }
      res.writeHead(405, { allow: 'GET, PUT' }).end();
    } catch (error) {
      if (!res.headersSent && !res.destroyed)
        res
          .writeHead(
            error instanceof SyntaxError
              ? 400
              : Number.isInteger(error?.status)
                ? error.status
                : 503,
          )
          .end();
      else if (!res.writableEnded) res.destroy();
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 5000;
  server.maxConnections = 32;
  return server;
}
if (
  process.argv[1] &&
  (pathToFileURL(process.argv[1]).href === import.meta.url ||
    pathToFileURL(process.argv[1]).href ===
      new URL('../../storage-broker/server.mjs', import.meta.url).href)
) {
  const raw = JSON.parse(process.env.SAPLINGS_NATIVE_BROKER_CONFIG ?? 'null');
  const secret = process.env.SAPLINGS_NATIVE_BROKER_SIGNING_KEY ?? '';
  if (
    !raw ||
    typeof raw.database !== 'string' ||
    raw.database === ':memory:' ||
    !/^[a-f0-9]{64}$/.test(secret)
  )
    throw Error('Persistent broker config and signing secret required');
  // Provision an empty mode-0600 file in a private, local durable directory first.
  const file = statSync(raw.database);
  if (!file.isFile() || (file.mode & 0o077) !== 0) throw Error('Private broker database required');
  const broker = openNativeStorageBroker({ ...raw, signingKey: Buffer.from(secret, 'hex') });
  const port = Number(process.env.SAPLINGS_NATIVE_BROKER_PORT ?? '8791');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid broker port');
  const server = createNativeBrokerServer(broker, process.env.SAPLINGS_GOVERNED_STORAGE_TOKEN);
  server.listen(port, '127.0.0.1');
  const stop = () => server.close(() => broker.close());
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
