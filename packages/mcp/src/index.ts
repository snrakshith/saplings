import { createMcpServer, type McpOptions } from './server.js';
import { serveStdio } from './stdio.js';
import { serveHttp } from './http.js';

export * from './types.js';
export * from './catalog.js';
export * from './server.js';
export * from './stdio.js';
export * from './http.js';
export * from './apply.js';
export * from './official.js';
export * from './local-tools.js';
export * from './authorization.js';

export async function runMcp(args: string[] = [], options: McpOptions = {}) {
  if (args.length === 0) {
    await serveStdio(createMcpServer(undefined, options));
    return;
  }
  if (args.length === 1 && args[0] === '--http-sdk') {
    if (Object.keys(options).length) throw new Error('Host extensions are stdio-only');
    const { createOfficialHttpApp } = await import('./official.js');
    const port = Number(process.env.SAPLINGS_MCP_PORT ?? '8765');
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
    const listener = createOfficialHttpApp(process.env.SAPLINGS_MCP_TOKEN ?? '').listen(
      port,
      '127.0.0.1',
    );
    process.once('SIGINT', () => listener.close());
    process.once('SIGTERM', () => listener.close());
    return;
  }
  if (args.length !== 1 || args[0] !== '--http')
    throw new Error('Usage: sapling mcp [--http | --http-sdk]');
  if (Object.keys(options).length) throw new Error('Host extensions are stdio-only');
  const server = await serveHttp(createMcpServer(), {
    token: process.env.SAPLINGS_MCP_TOKEN ?? '',
    port: Number(process.env.SAPLINGS_MCP_PORT ?? '8765'),
  });
  const close = () => server.close();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  process.stderr.write('Saplings MCP listening on loopback\n');
}
