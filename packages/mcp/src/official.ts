import { timingSafeEqual } from 'node:crypto';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { createCatalog, loadSnapshot } from './catalog.js';
import { createTools } from './tools.js';
import { object, validateArguments } from './validation.js';
import type { PackageSnapshot, Schema } from './types.js';
import type { AuthorizedHttpOptions } from './types.js';
import { resourceDiscovery } from './discovery.js';
import { serverInfo } from './server-info.js';

function schemaFor(definition: Schema) {
  const required = definition.required as string[];
  const fields: Record<string, z.ZodType> = {};
  for (const [name, value] of Object.entries(object(definition.properties))) {
    const field = object(value);
    const rule =
      field.type === 'integer'
        ? z.number().int().min(Number(field.minimum)).max(Number(field.maximum))
        : Array.isArray(field.enum)
          ? z.enum(field.enum as [string, ...string[]])
          : z
              .string()
              .min(Number(field.minLength ?? 1))
              .max(Number(field.maxLength ?? 4096));
    fields[name] = required.includes(name) ? rule : rule.optional();
  }
  return z.strictObject(fields);
}

export function createOfficialServer(snapshot: PackageSnapshot = loadSnapshot()) {
  const catalog = createCatalog(snapshot);
  const server = new McpServer(serverInfo);
  for (const tool of createTools(catalog)) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: schemaFor(tool.inputSchema),
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      async (input) => {
        try {
          const value = await tool.run(validateArguments(input, tool.inputSchema));
          const output = JSON.stringify(value);
          if (!output || Buffer.byteLength(output) > 1024 * 1024) throw new Error('Output limit');
          return { content: [{ type: 'text' as const, text: output }] };
        } catch {
          return {
            content: [{ type: 'text' as const, text: 'Invalid input or unavailable result.' }],
            isError: true,
          };
        }
      },
    );
  }
  server.registerResource(
    'package-catalog',
    'saplings://packages',
    { mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: 'application/json', text: JSON.stringify(catalog.list()) },
      ],
    }),
  );
  server.registerResource(
    'catalog-summary',
    'saplings://catalog',
    { mimeType: 'application/json' },
    async (uri) => ({
      contents: [
        { uri: uri.href, mimeType: 'application/json', text: JSON.stringify(catalog.summary()) },
      ],
    }),
  );
  for (const entry of catalog.list()) {
    server.registerResource(
      entry.name,
      'saplings://package/' + encodeURIComponent(entry.name),
      { mimeType: 'text/markdown' },
      async (uri) => ({
        contents: [
          { uri: uri.href, mimeType: 'text/markdown', text: catalog.get(entry.name).readme },
        ],
      }),
    );
  }
  server.registerPrompt(
    'security_review',
    {
      description: 'Review tenant isolation, authentication and release gates.',
      argsSchema: z.object({ goal: z.string().trim().min(1).max(4000) }),
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: { type: 'text', text: 'Review tenant isolation and release gates.\n' + goal },
        },
      ],
    }),
  );
  server.registerPrompt(
    'saas_architecture',
    {
      description: 'Plan a SaaS with existing Saplings capabilities.',
      argsSchema: z.object({ goal: z.string().trim().min(1).max(4000) }),
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Discover existing capabilities and review release gates before applying.\n' + goal,
          },
        },
      ],
    }),
  );
  return server;
}

export function createOfficialHttpApp(token: string) {
  if (!/^[A-Za-z0-9._~-]{32,256}$/.test(token)) throw new Error('Random token required');
  const expected = Buffer.from('Bearer ' + token);
  const app = createMcpExpressApp({ host: '127.0.0.1' });
  app.disable('x-powered-by');
  const handler = toNodeHandler(createMcpHandler(() => createOfficialServer()));
  app.all('/mcp', (req, res) => {
    if (req.headers.origin !== undefined) {
      res.sendStatus(403);
      return;
    }
    const actual = Buffer.from(req.headers.authorization ?? '');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      res.sendStatus(401);
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    void handler(req, res, req.body);
  });
  return app;
}

/** Gateway-facing reference adapter. The host must bind to loopback and terminate TLS upstream. */
export function createAuthorizedHttpApp(options: AuthorizedHttpOptions) {
  const app = createMcpExpressApp({ host: '127.0.0.1' });
  app.disable('x-powered-by');
  const discovery = options.discovery && resourceDiscovery(options.discovery);
  if (discovery) app.get(discovery.path, (_req, res) => res.json(discovery.metadata));
  let active = 0;
  app.all('/mcp', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.origin !== undefined) {
      res.sendStatus(403);
      return;
    }
    const credential = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!credential || credential.length > 16384) {
      res.setHeader('WWW-Authenticate', discovery?.challenge ?? 'Bearer');
      res.sendStatus(401);
      return;
    }
    if (active >= 16) {
      res.sendStatus(503);
      return;
    }
    active++;
    try {
      const principal = await options.authorize(credential);
      if (!principal?.actorId || !principal.tenantId) {
        res.setHeader('WWW-Authenticate', discovery?.challenge ?? 'Bearer');
        res.sendStatus(401);
        return;
      }
      // No tenant identifiers from request headers or tool arguments.
      const snapshot = await options.snapshotFor(Object.freeze({ ...principal }));
      const handler = toNodeHandler(createMcpHandler(() => createOfficialServer(snapshot)));
      await handler(req, res, req.body);
    } catch {
      if (!res.headersSent) res.sendStatus(503);
      else res.end();
    } finally {
      active--;
    }
  });
  return app;
}
