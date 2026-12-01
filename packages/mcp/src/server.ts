import { McpServer } from '@modelcontextprotocol/server';
import { createCatalog, loadSnapshot } from './catalog.js';
import { createTools } from './tools/index.js';
import { createLocalTools, toolAnnotations, type LocalOptions } from './tools/local.js';
import { validateArguments } from './validation/index.js';
import { schemaFor } from './validation/schema.js';
import { registerResources } from './resources/index.js';
import { registerPrompts } from './prompts/index.js';
import { emitToolEvent, type ToolEvent } from './telemetry/index.js';
import type { PackageSnapshot } from './types.js';
import { serverInfo } from './server-info.js';

export interface McpOptions extends LocalOptions {
  onToolEvent?: (event: ToolEvent) => void;
}

export function createMcpServer(
  snapshot: PackageSnapshot = loadSnapshot(),
  options: McpOptions = {},
) {
  const catalog = createCatalog(snapshot);
  const server = new McpServer(serverInfo);
  for (const tool of [...createTools(catalog), ...createLocalTools(options)]) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: schemaFor(tool.inputSchema),
        annotations: toolAnnotations(tool.name),
      },
      async (input) => {
        const started = performance.now();
        try {
          const value = await tool.run(validateArguments(input, tool.inputSchema));
          const output = JSON.stringify(value);
          if (!output || Buffer.byteLength(output) > 1024 * 1024) throw new Error('Output limit');
          emitToolEvent(options.onToolEvent, {
            tool: tool.name,
            outcome: 'success',
            durationMs: performance.now() - started,
          });
          return { content: [{ type: 'text' as const, text: output }] };
        } catch {
          emitToolEvent(options.onToolEvent, {
            tool: tool.name,
            outcome: 'error',
            durationMs: performance.now() - started,
          });
          return {
            content: [{ type: 'text' as const, text: 'Invalid input or unavailable result.' }],
            isError: true,
          };
        }
      },
    );
  }
  registerResources(server, catalog);
  registerPrompts(server);
  return server;
}

/** Compatibility name; same official SDK factory. */
export const createOfficialServer = createMcpServer;
