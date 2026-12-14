import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkServerIdentity } from 'node:tls';

/** Local HTTPS transport only. Generates a temporary certificate; never disables TLS validation. */
export async function startTlsFixture(handler) {
  const root = mkdtempSync(join(tmpdir(), 'saplings-tls-fixture-'));
  let server;
  try {
    const keyPath = join(root, 'key.pem');
    const certPath = join(root, 'cert.pem');
    // Fixed executable and arguments; only paths created in this private temp directory.
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-sha256',
        '-days',
        '1',
        '-nodes',
        '-subj',
        '/CN=127.0.0.1',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        keyPath,
        '-out',
        certPath,
      ],
      { stdio: 'ignore', timeout: 15000 },
    );
    const cert = readFileSync(certPath);
    server = createServer({ key: readFileSync(keyPath), cert, minVersion: 'TLSv1.2' }, handler);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const port = server.address().port;
    return {
      mode: 'mock',
      async get(path, headers = {}, trust = true) {
        if (!/^\/[a-zA-Z0-9/_.-]*$/.test(path) || path.startsWith('//'))
          throw Error('Invalid local fixture path');
        return new Promise((resolve, reject) => {
          const req = request(
            {
              hostname: '127.0.0.1',
              port,
              path,
              headers,
              ca: trust ? cert : undefined,
              // Verify the fixed transport address independently of the HTTP Host under test.
              checkServerIdentity: (_hostname, certificate) =>
                checkServerIdentity('127.0.0.1', certificate),
              timeout: 3000,
            },
            (res) => {
              const chunks = [];
              res.on('data', (chunk) => chunks.push(chunk));
              res.on('error', reject);
              res.on('end', () =>
                resolve({
                  status: res.statusCode,
                  headers: res.headers,
                  body: Buffer.concat(chunks).toString('utf8'),
                }),
              );
            },
          );
          req.on('error', reject);
          req.on('timeout', () => req.destroy(Error('Fixture TLS request timed out')));
          req.end();
        });
      },
      async close() {
        try {
          await new Promise((resolve, reject) =>
            server.close((error) => (error ? reject(error) : resolve())),
          );
        } finally {
          rmSync(root, { recursive: true, force: true });
        }
      },
    };
  } catch (error) {
    server?.close();
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
