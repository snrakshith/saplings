import { test } from 'vitest';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createAuthorizedHttpApp, loadSnapshot } from '../dist/index.js';

test('official clients discover and use only their verified package snapshot', async () => {
  const snapshot = loadSnapshot();
  const visible = new Map([
    ['first', '@saplings/uikit'],
    ['second', '@saplings/data-grid'],
  ]);
  const app = createAuthorizedHttpApp({
    authorize: async (token) =>
      visible.has(token) ? { actorId: 'developer', tenantId: token } : undefined,
    snapshotFor: async (principal) => ({
      packages: snapshot.packages.filter((p) => p.name === visible.get(principal.tenantId)),
    }),
    discovery: {
      resourceUrl: 'https://gateway.example/mcp',
      issuerUrl: 'https://identity.example/realms/dev',
    },
  });
  const listener = app.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const origin = 'http://127.0.0.1:' + listener.address().port;
  try {
    const denied = await fetch(origin + '/mcp', { method: 'POST' });
    assert.equal(denied.status, 401);
    const metadataUrl = new URL(
      denied.headers.get('www-authenticate').match(/resource_metadata="([^"]+)"/)[1],
    );
    assert.equal(metadataUrl.origin, 'https://gateway.example');
    const metadata = await (await fetch(origin + metadataUrl.pathname)).json();
    assert.equal(metadata.resource, 'https://gateway.example/mcp');
    assert.deepEqual(metadata.authorization_servers, ['https://identity.example/realms/dev']);
    for (const [token, name] of visible) {
      const client = new Client(
        { name: 'integration', version: '1.0.0' },
        { versionNegotiation: { mode: token === 'first' ? 'legacy' : { pin: '2026-07-28' } } },
      );
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
            requestInit: { headers: { authorization: 'Bearer ' + token } },
          }),
        );
        if (token === 'second') assert.equal(client.getNegotiatedProtocolVersion(), '2026-07-28');
        const tools = await client.listTools();
        assert.deepEqual(
          tools.tools.find((t) => t.name === 'create_application').inputSchema.properties.profile
            .enum,
          ['react', 'node', 'project-management'],
        );
        const scaffolds = await client.callTool({ name: 'list_scaffolds', arguments: {} });
        assert.deepEqual(JSON.parse(scaffolds.content[0].text), []);
        const unavailable = await client.callTool({
          name: 'create_application',
          arguments: { name: 'hidden', profile: 'project-management' },
        });
        assert.equal(unavailable.isError, true);
        const result = await client.callTool({ name: 'list_packages', arguments: {} });
        assert.deepEqual(
          JSON.parse(result.content[0].text).map((p) => p.name),
          [name],
        );
        const resource = (await client.listResources()).resources.find((r) => r.name === name);
        assert.match(
          (await client.readResource({ uri: resource.uri })).contents[0].text,
          new RegExp(name),
        );
        const other = [...visible.values()].find((p) => p !== name);
        assert.equal(
          (await client.callTool({ name: 'get_package_api', arguments: { package: other } }))
            .isError,
          true,
        );
        assert.ok(
          (
            await client.getPrompt({
              name: 'saas_architecture',
              arguments: { goal: 'a team calendar' },
            })
          ).messages.length,
        );
      } finally {
        await client.close();
      }
    }
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('official SDK client connects to the shipped CLI over stdio', async () => {
  const cli = fileURLToPath(new URL('../../cli/dist/index.js', import.meta.url));
  const transport = new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp'] });
  const client = new Client({ name: 'stdio-consumer', version: '1.0.0' });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: 'search_capabilities',
      arguments: { query: 'billing', limit: 1 },
    });
    const [feature] = JSON.parse(result.content[0].text);
    assert.match(feature.id, /^SAAS-/);
    assert.equal(
      (await client.listTools()).tools.some((t) => t.name === 'invoke_host_plugin'),
      false,
    );
  } finally {
    await client.close();
  }
});
