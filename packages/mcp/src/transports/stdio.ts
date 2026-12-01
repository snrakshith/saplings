import { serveStdio as serveSdkStdio } from '@modelcontextprotocol/server/stdio';
import { createMcpServer, type McpOptions } from '../server.js';

export async function serveStdio(options: McpOptions = {}) {
  await serveSdkStdio(() => createMcpServer(undefined, options));
}
