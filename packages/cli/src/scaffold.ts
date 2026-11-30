import { promises as fs } from 'node:fs';
import { join } from 'node:path';

export async function scaffoldApp(directory: string, name: string): Promise<void> {
  if (!/^[a-z][a-z0-9-]{0,63}$/.test(name)) throw Error('Invalid application name');
  // Exclusive directory creation avoids overwriting an existing project.
  await fs.mkdir(directory);
  try {
    const manifest = {
      name,
      version: '0.1.0',
      private: true,
      type: 'module',
      engines: { node: '>=22' },
      scripts: { start: 'node server.mjs', test: 'node --test server.test.mjs' },
    };
    const server = [
      "import { createServer } from 'node:http';",
      "import { pathToFileURL } from 'node:url';",
      '',
      'export function createApp() {',
      '  return createServer((req, res) => {',
      "    const healthy = req.method === 'GET' && req.url === '/healthz';",
      '    res.writeHead(healthy ? 200 : 404, {',
      "      'content-type': 'application/json',",
      "      'cache-control': 'no-store',",
      "      'x-content-type-options': 'nosniff',",
      '    });',
      "    res.end(JSON.stringify(healthy ? { status: 'ok' } : { error: 'not found' }));",
      '  });',
      '}',
      '',
      'if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {',
      '  const port = Number(process.env.PORT ?? 3000);',
      "  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');",
      "  const server = createApp().listen(port, '127.0.0.1');",
      "  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());",
      '}',
      '',
    ].join('\n');
    const test = [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      "import { once } from 'node:events';",
      "import { createApp } from './server.mjs';",
      '',
      "test('health endpoint', async () => {",
      "  const server = createApp().listen(0, '127.0.0.1');",
      '  try {',
      "    await once(server, 'listening');",
      '    const response = await fetch("http://127.0.0.1:" + server.address().port + "/healthz");',
      '    assert.equal(response.status, 200);',
      "    assert.deepEqual(await response.json(), { status: 'ok' });",
      '  } finally {',
      '    server.close();',
      '  }',
      '});',
      '',
    ].join('\n');
    for (const [file, contents] of Object.entries({
      'package.json': JSON.stringify(manifest, null, 2) + '\n',
      'server.mjs': server,
      'server.test.mjs': test,
      '.gitignore': 'node_modules/\n.env\n',
    })) {
      await fs.writeFile(join(directory, file), contents, { flag: 'wx', encoding: 'utf8' });
    }
  } catch (error) {
    // Keep a partially created directory for inspection; never recursively delete user files.
    throw new Error('Scaffold creation failed; inspect the new directory', { cause: error });
  }
}
