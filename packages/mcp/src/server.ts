import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { getPackageContract, loadPackages, searchCapabilities } from './discovery.js';

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
const result = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
});

export function createSaplingsServer() {
  const packages = loadPackages();
  const version = packages.find((item) => item.name === '@saplings/mcp')?.version;
  if (!version) throw new Error('MCP package metadata missing');
  const server = new McpServer({ name: 'saplings', version });

  server.registerTool(
    'list_packages',
    {
      description: 'List versioned Saplings packages in this build snapshot.',
      inputSchema: z.object({
        offset: z.number().int().min(0).max(10000).default(0),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: readOnly,
    },
    async ({ offset, limit }) =>
      result({
        total: packages.length,
        packages: packages.slice(offset, offset + limit),
      }),
  );
  server.registerTool(
    'search_capabilities',
    {
      description: 'Search the canonical SaaS catalog, retaining delivery status and limitations.',
      inputSchema: z.object({
        query: z.string().trim().min(1).max(200),
        limit: z.number().int().min(1).max(50).default(20),
      }),
      annotations: readOnly,
    },
    async ({ query, limit }) => result(searchCapabilities(query, limit)),
  );
  server.registerTool(
    'get_package_contract',
    {
      description: 'Return manifest exports, types entry and dependencies for an exact version.',
      inputSchema: z.object({
        name: z.string().max(100).regex(/^@saplings\/[a-z0-9-]+$/),
        version: z.string().min(1).max(64),
      }),
      annotations: readOnly,
    },
    async ({ name, version: requested }) => {
      const contract = getPackageContract(packages, name, requested);
      return contract
        ? result(contract)
        : { ...result({ error: 'Package or exact version not present in this build' }), isError: true };
    },
  );
  server.registerTool(
    'get_cli_workflow',
    {
      description: 'Return existing CLI commands for manual review; never execute them.',
      inputSchema: z.object({
        workflow: z.enum(['catalog', 'scaffold', 'quality', 'security', 'doctor']),
      }),
      annotations: readOnly,
    },
    async ({ workflow }) =>
      result({
        command: {
          catalog: 'sapling catalog',
          scaffold: 'sapling create --path ./my-service --name my-service',
          quality: 'sapling quality',
          security: 'sapling scan --path .',
          doctor: 'sapling doctor',
        }[workflow],
        execution: 'manual-review-required',
      }),
  );

  server.registerResource(
    'package-catalog',
    'saplings://catalog/packages',
    { mimeType: 'application/json' },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(packages) }],
    }),
  );
  server.registerPrompt(
    'plan_saas_application',
    {
      description: 'Plan a SaaS using existing catalog capabilities and explicit release gates.',
      argsSchema: z.object({ requirements: z.string().trim().min(1).max(4000) }),
    },
    ({ requirements }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              'Use list_packages and search_capabilities first. Check exact versions and limitations. ' +
              'Propose tenancy, authentication, tests, and deployment gates; do not execute or deploy.\n' +
              requirements,
          },
        },
      ],
    }),
  );
  return server;
}
