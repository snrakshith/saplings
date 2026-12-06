import type { McpOptions } from './server.js';
import { serveStdio } from './transports/stdio.js';
import { createOfficialHttpApp } from './transports/http.js';

export * from './types.js';
export * from './catalog.js';
export * from './server.js';
export * from './transports/stdio.js';
export * from './transports/http.js';
export * from './apply.js';
export * from './generators/category-templates.js';
export * from './tools/local.js';
export * from './authorization/index.js';
export * from './telemetry/index.js';

export async function runMcp(args: string[] = [], options: McpOptions = {}) {
  if (args.length === 0) {
    await serveStdio(options);
    return;
  }
  if (args.length !== 1 || !['--http', '--http-sdk'].includes(args[0]))
    throw new Error('Usage: sapling mcp [--http]');
  if (Object.keys(options).length) throw new Error('Host extensions are stdio-only');
  const port = Number(process.env.SAPLINGS_MCP_PORT ?? '8765');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  const app = createOfficialHttpApp(process.env.SAPLINGS_MCP_TOKEN ?? '');
  const listener = app.listen(port, '127.0.0.1');
  listener.requestTimeout = 15000;
  listener.headersTimeout = 5000;
  listener.keepAliveTimeout = 5000;
  listener.maxConnections = 32;
  await new Promise<void>((resolve, reject) => {
    listener.once('listening', resolve);
    listener.once('error', reject);
  });
  process.once('SIGINT', () => listener.close());
  process.once('SIGTERM', () => listener.close());
  process.stderr.write('Saplings MCP listening on loopback\n');
}

export * from './console-tools.js';
export * from './reviewed-scaffold.js';
export * from './source-archive.js';

export * from './batch-9-guard.js';

export * from './isolated-host-operation.js';
