import { timingSafeEqual } from 'node:crypto';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { createCatalog, loadSnapshot } from './catalog.js';
import { createTools } from './tools.js';
import { object, validateArguments } from './validation.js';
import type { Schema } from './types.js';

function schemaFor(definition: Schema) {
  const required = definition.required as string[];
  const fields: Record<string, z.ZodType> = {};
  for (const [name, value] of Object.entries(object(definition.properties))) {
    const field = object(value);
    const rule =
      field.type === 'integer'
        ? z.number().int().min(Number(field.minimum)).max(Number(field.maximum))
        : z.string().min(Number(field.minLength ?? 1)).max(Number(field.maxLength ?? 4096));
    fields[name] = required.includes(name) ? rule : rule.optional();
  }
  return z.strictObject(fields);
}

export function createOfficialServer() {
  const catalog = createCatalog(loadSnapshot());
  const server = new McpServer({
    name: 'saplings-mcp',
    version: catalog.get('@saplings/mcp').version,
  });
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
  const handler = toNodeHandler(createMcpHandler(createOfficialServer));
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
