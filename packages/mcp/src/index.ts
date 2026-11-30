import { createMcpServer, type McpOptions } from './server.js';
import { serveStdio } from './stdio.js';
import { serveHttp } from './http.js';

export * from './types.js';
export * from './catalog.js';
export * from './server.js';
export * from './stdio.js';
export * from './http.js';
export * from './apply.js';

export async function runMcp(args: string[] = [], options: McpOptions = {}) {
  if (args.length === 0) {
    await serveStdio(createMcpServer(undefined, options));
    return;
  }
  if (args.length !== 1 || args[0] !== '--http') throw new Error('Usage: sapling mcp [--http]');
  if (options.scanWorkspace) throw new Error('Workspace scanning is stdio-only');
  const server = await serveHttp(createMcpServer(), {
    token: process.env.SAPLINGS_MCP_TOKEN ?? '',
    port: Number(process.env.SAPLINGS_MCP_PORT ?? '8765'),
  });
  const close = () => server.close();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  process.stderr.write('Saplings MCP listening on loopback\n');
}
