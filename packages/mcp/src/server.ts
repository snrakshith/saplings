import { serverInfo } from './server-info.js';
import { createCatalog, loadSnapshot } from './catalog.js';
import { createTools } from './tools.js';
import { createLocalTools, toolAnnotations, type LocalOptions } from './local-tools.js';
import { object, string, validateArguments } from './validation.js';
import type { Arguments, PackageSnapshot } from './types.js';

export const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26'] as const;
const supported = (version: unknown) => protocolVersions.some((item) => item === version);
const capabilities = { tools: {}, resources: {}, prompts: {} };
const instructions =
  'Reuse Saplings capabilities; review all previews and release evidence before applying.';
type Id = string | number | null;
type RpcResponse =
  | { jsonrpc: '2.0'; id: Id; result: unknown }
  | { jsonrpc: '2.0'; id: Id; error: { code: number; message: string } };
export const rpcError = (id: Id, code: number, message: string): RpcResponse => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
});
const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: '2.0', id, result });

const prompts = [
  { name: 'saas_architecture', description: 'Plan a SaaS app using existing Saplings modules.' },
  {
    name: 'security_review',
    description: 'Review tenant isolation, authentication and release gates.',
  },
].map((item) => ({
  ...item,
  arguments: [{ name: 'goal', description: 'Application goal or review context', required: true }],
}));

export type McpOptions = LocalOptions;

export function createMcpServer(
  snapshot: PackageSnapshot = loadSnapshot(),
  options: McpOptions = {},
) {
  const catalog = createCatalog(snapshot);
  const publicTools = createTools(catalog);
  const hostTools = [...publicTools, ...createLocalTools(options)];
  const packageUri = (name: string) => 'saplings://package/' + encodeURIComponent(name);
  const resources = [
    { uri: 'saplings://packages', name: 'Package index', mimeType: 'application/json' },
    { uri: 'saplings://catalog', name: 'SaaS catalog summary', mimeType: 'application/json' },
    ...catalog.list().map((entry) => ({
      uri: packageUri(entry.name),
      name: entry.name,
      mimeType: 'text/markdown',
    })),
  ];
  const resourceNames = new Map(
    catalog.list().map((entry) => [packageUri(entry.name), entry.name]),
  );
  function createSession(stateless = false, transport: 'stdio' | 'http' = 'stdio') {
    const tools = transport === 'http' ? publicTools : hostTools;
    const entries = new Map(tools.map((tool) => [tool.name, tool]));
    let version: string | undefined;
    let initialized = false;
    async function dispatch(message: unknown): Promise<RpcResponse | undefined> {
      let req: Arguments;
      try {
        req = object(message);
      } catch {
        return rpcError(null, -32600, 'Invalid request');
      }
      const id = req.id;
      const validId =
        typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id));
      const hasId = Object.hasOwn(req, 'id');
      const replyId = validId ? (id as string | number) : null;
      if (req.jsonrpc !== '2.0' || typeof req.method !== 'string' || (hasId && !validId))
        return rpcError(replyId, -32600, 'Invalid request');
      const method = req.method;
      if (!hasId) {
        if (method === 'notifications/initialized' && version) initialized = true;
        return undefined;
      }
      try {
        const params = req.params === undefined ? {} : object(req.params);
        if (method === 'initialize') {
          if (version && !stateless) return rpcError(replyId, -32600, 'Already initialized');
          const requested = string(params, 'protocolVersion', 64);
          version = supported(requested) ? requested : protocolVersions[0];
          return ok(replyId, { protocolVersion: version, capabilities, serverInfo, instructions });
        }
        if (method === 'ping') return ok(replyId, {});
        if (!stateless && !initialized) return rpcError(replyId, -32000, 'Server not initialized');
        if (method === 'tools/list')
          return ok(replyId, {
            tools: tools.map(({ name, description, inputSchema }) => ({
              name,
              description,
              inputSchema,
              annotations: toolAnnotations(name),
            })),
          });
        if (method === 'tools/call') {
          const tool = entries.get(string(params, 'name', 128));
          if (!tool) return rpcError(replyId, -32602, 'Unknown tool');
          try {
            const args = validateArguments(params.arguments, tool.inputSchema);
            const result = await tool.run(args);
            const output = JSON.stringify(result, null, 2);
            if (output === undefined || Buffer.byteLength(output) > 1024 * 1024)
              throw new Error('Tool output exceeds limit');
            return ok(replyId, {
              content: [{ type: 'text', text: output }],
            });
          } catch {
            return ok(replyId, {
              content: [
                { type: 'text', text: 'Tool failed: invalid input or unavailable catalog entry.' },
              ],
              isError: true,
            });
          }
        }
        if (method === 'resources/list') return ok(replyId, { resources });
        if (method === 'resources/templates/list') return ok(replyId, { resourceTemplates: [] });
        if (method === 'resources/read') {
          const uri = string(params, 'uri', 512);
          const name = resourceNames.get(uri);
          const text =
            uri === 'saplings://packages'
              ? JSON.stringify(catalog.list(), null, 2)
              : uri === 'saplings://catalog'
                ? JSON.stringify(catalog.summary(), null, 2)
                : name
                  ? catalog.get(name).readme
                  : undefined;
          if (text === undefined) return rpcError(replyId, -32002, 'Resource not found');
          return ok(replyId, {
            contents: [{ uri, mimeType: name ? 'text/markdown' : 'application/json', text }],
          });
        }
        if (method === 'prompts/list') return ok(replyId, { prompts });
        if (method === 'prompts/get') {
          const name = string(params, 'name', 128);
          if (!prompts.some((prompt) => prompt.name === name))
            return rpcError(replyId, -32602, 'Unknown prompt');
          const goal = string(object(params.arguments), 'goal', 4000);
          const guidance =
            name === 'security_review'
              ? 'Inspect tenant isolation, server authorization, credential handling and evidence gaps.'
              : 'Discover compatible packages and SaaS features; prefer existing APIs and reference examples.';
          return ok(replyId, {
            messages: [
              { role: 'user', content: { type: 'text', text: guidance + '\nContext: ' + goal } },
            ],
          });
        }
        return rpcError(replyId, -32601, 'Method not found');
      } catch {
        return rpcError(replyId, -32602, 'Invalid params');
      }
    }
    return { dispatch };
  }
  return { createSession };
}

export type SaplingsMcpServer = ReturnType<typeof createMcpServer>;
