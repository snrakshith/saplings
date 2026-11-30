import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createSaplingsServer } from './server.js';

export function createLocalHttpApp() {
  const app = createMcpExpressApp({ host: '127.0.0.1' });
  app.disable('x-powered-by');
  const handler = toNodeHandler(createMcpHandler(createSaplingsServer));
  app.all('/mcp', (req, res) => void handler(req, res, req.body));
  return app;
}
