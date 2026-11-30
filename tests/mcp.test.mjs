import { test } from 'vitest';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createMcpServer,
  serveStdio,
  serveHttp,
  applyGenerationPlan,
} from '../packages/mcp/dist/index.js';

const rpc = (id, method, params = {}) => ({ jsonrpc: '2.0', id, method, params });
const initialize = rpc(1, 'initialize', {
  protocolVersion: '2025-11-25',
  capabilities: {},
  clientInfo: { name: 'test', version: '1' },
});
const ready = { jsonrpc: '2.0', method: 'notifications/initialized' };
const call = (id, name, args = {}) => rpc(id, 'tools/call', { name, arguments: args });

test('MCP handshake, actual package discovery, resources and prompts', async () => {
  const session = createMcpServer().createSession();
  assert.equal((await session.dispatch(rpc(0, 'tools/list'))).error.code, -32000);
  const hello = await session.dispatch(initialize);
  assert.equal(hello.result.protocolVersion, '2025-11-25');
  assert.equal(await session.dispatch(ready), undefined);
  const list = await session.dispatch(rpc(2, 'tools/list'));
  assert.ok(list.result.tools.some((tool) => tool.name === 'create_application'));
  const packages = await session.dispatch(call(3, 'list_packages'));
  const entries = JSON.parse(packages.result.content[0].text);
  assert.ok(entries.some((entry) => entry.name === '@saplings/client'));
  const resource = await session.dispatch(
    rpc(4, 'resources/read', { uri: 'saplings://package/%40saplings%2Fclient' }),
  );
  assert.match(resource.result.contents[0].text, /createClient/);
  const prompt = await session.dispatch(
    rpc(5, 'prompts/get', { name: 'security_review', arguments: { goal: 'test' } }),
  );
  assert.match(prompt.result.messages[0].content.text, /tenant isolation/);
});

test('generator previews and strict validation never perform filesystem writes', async () => {
  const session = createMcpServer().createSession(true);
  const result = await session.dispatch(
    call(1, 'create_application', {
      name: 'my-app',
      profile: 'react',
    }),
  );
  const plan = JSON.parse(result.result.content[0].text);
  assert.ok(plan.files.some((file) => file.path === 'src/main.tsx'));
  assert.match(plan.files.find((file) => file.path === 'src/main.tsx').content, /DataGrid/);
  for (const name of ['../outside', 'bad--name', 'bad-']) {
    const invalid = await session.dispatch(call(2, 'generate_data_grid', { name }));
    assert.equal(invalid.result.isError, true);
  }
  const extra = await session.dispatch(call(3, 'list_packages', { unknown: true }));
  assert.equal(extra.result.isError, true);
  const unknown = await session.dispatch(call(4, 'constructor'));
  assert.equal(unknown.error.code, -32602);
  const arbitraryFile = await session.dispatch(
    rpc(5, 'resources/read', { uri: 'file:///etc/passwd' }),
  );
  assert.equal(arbitraryFile.error.code, -32002);
});

test('stdio supports split messages, parse errors and notifications without responses', async () => {
  const output = [];
  const wire = [initialize, ready, rpc(2, 'tools/list')].map(JSON.stringify).join('\n') + '\n';
  await serveStdio(
    createMcpServer(),
    Readable.from([wire.slice(0, 7), wire.slice(7), 'not json\n']),
    new Writable({
      write(chunk, _encoding, callback) {
        output.push(chunk.toString());
        callback();
      },
    }),
  );
  const messages = output.join('').trim().split('\n').map(JSON.parse);
  assert.equal(messages.length, 3);
  assert.equal(messages[0].id, 1);
  assert.equal(messages[1].id, 2);
  assert.equal(messages[2].error.code, -32700);
});

test('HTTP loopback requires credentials and rejects origins and unsupported methods', async () => {
  const token = 'fixture-token-abcdefghijklmnopqrstuvwxyz';
  let runs = 0;
  const server = await serveHttp(
    createMcpServer(undefined, { runQualityChecks: async () => ++runs }),
    { token, port: 0 },
  );
  const url = 'http://127.0.0.1:' + server.address().port + '/mcp';
  const headers = {
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  const post = (extra = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify(initialize),
    });
  try {
    assert.equal((await post({ Authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await post({ Origin: 'https://example.test' })).status, 403);
    assert.equal((await fetch(url, { headers })).status, 405);
    const response = await post();
    assert.equal(response.status, 200);
    assert.equal((await response.json()).result.protocolVersion, '2025-11-25');
    const dispatch = async (message) =>
      (await fetch(url, { method: 'POST', headers, body: JSON.stringify(message) })).json();
    const list = await dispatch(rpc(2, 'tools/list'));
    assert.equal(
      list.result.tools.some((tool) => tool.name === 'run_quality_checks'),
      false,
    );
    assert.equal((await dispatch(call(3, 'run_quality_checks'))).error.code, -32602);
    assert.equal(runs, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('reference generators return bundled files and no arbitrary path access', async () => {
  const session = createMcpServer().createSession(true);
  const helm = await session.dispatch(call(1, 'generate_helm_chart'));
  const preview = JSON.parse(helm.result.content[0].text);
  assert.ok(preview.files.some((file) => file.path.endsWith('/Chart.yaml')));
  const invalid = await session.dispatch(call(2, 'configure_auth', { path: '/etc/passwd' }));
  assert.equal(invalid.result.isError, true);
  const result = await session.dispatch(
    call(3, 'analyze_project', { manifest: '{"dependencies":{"@saplings/client":"0.3.0"}}' }),
  );
  assert.deepEqual(JSON.parse(result.result.content[0].text).declared, ['@saplings/client']);
});

test('workspace scanning is opt-in and accepts no agent-controlled target', async () => {
  const standard = createMcpServer().createSession(true);
  assert.equal((await standard.dispatch(call(1, 'scan_security'))).error.code, -32602);
  let scans = 0;
  const local = createMcpServer(undefined, {
    scanWorkspace: async () => ({ scannedFiles: ++scans }),
  }).createSession(true);
  const invalid = await local.dispatch(call(2, 'scan_security', { root: '/other' }));
  assert.equal(invalid.result.isError, true);
  assert.equal(scans, 0);
  const result = await local.dispatch(call(3, 'scan_security'));
  assert.deepEqual(JSON.parse(result.result.content[0].text), { scannedFiles: 1 });
});

test('business module preview uses server-side authorization', async () => {
  const session = createMcpServer().createSession(true);
  const result = await session.dispatch(call(1, 'generate_module', { name: 'projects' }));
  const plan = JSON.parse(result.result.content[0].text);
  assert.match(plan.files[0].content, /sdk.authorize/);
  assert.equal(plan.files[0].path, 'src/modules/projects/index.ts');
});

test('CLI stdio entry point completes an actual MCP subprocess conversation', () => {
  const input =
    [initialize, ready, call(2, 'search_capabilities', { query: 'billing' })]
      .map(JSON.stringify)
      .join('\n') + '\n';
  const output = execFileSync(process.execPath, ['packages/cli/dist/index.js', 'mcp'], {
    input,
    encoding: 'utf8',
    timeout: 10000,
    maxBuffer: 1024 * 1024,
  });
  const messages = output.trim().split('\n').map(JSON.parse);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].result.serverInfo.name, 'saplings-mcp');
  const features = JSON.parse(messages[1].result.content[0].text);
  assert.ok(features.length > 0);
  assert.ok(features.every((feature) => feature.id.startsWith('SAAS-')));
});

test('CLI opt-in source scanning invokes the real scanner in a disposable workspace', () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-mcp-fixture-'));
  try {
    writeFileSync(join(directory, 'package.json'), '{"name":"fixture"}');
    writeFileSync(join(directory, 'example.js'), 'const demo = 1;\n');
    const input =
      [initialize, ready, call(2, 'scan_security')].map(JSON.stringify).join('\n') + '\n';
    const output = execFileSync(
      process.execPath,
      ['packages/cli/dist/index.js', 'mcp', '--scan-root', directory],
      { input, encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 },
    );
    const messages = output.trim().split('\n').map(JSON.parse);
    assert.equal(messages.length, 2);
    const report = JSON.parse(messages[1].result.content[0].text);
    assert.ok(report.scannedFiles > 0);
    assert.ok(Array.isArray(report.notExecutedScannerIds));
    assert.equal(Object.hasOwn(report, 'root'), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('apply creates a new project only, rejects traversal and never executes generated commands', async () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-apply-')));
  try {
    const target = join(directory, 'new-project');
    const plan = {
      files: [{ path: 'src/main.ts', content: 'export const value = 1;\n' }],
      commands: ['never execute this'],
    };
    await assert.rejects(
      applyGenerationPlan({ files: [{ path: '../outside', content: 'no' }] }, target),
      /Unsafe/,
    );
    assert.equal(existsSync(target), false);
    await applyGenerationPlan(plan, target);
    assert.equal(readFileSync(join(target, 'src/main.ts'), 'utf8'), plan.files[0].content);
    await assert.rejects(applyGenerationPlan(plan, target), { code: 'EEXIST' });
    await assert.rejects(
      applyGenerationPlan(
        {
          files: [
            { path: 'A', content: '1' },
            { path: 'a/b', content: '2' },
          ],
        },
        join(directory, 'conflict'),
      ),
      /Conflicting/,
    );
    assert.equal(existsSync(join(directory, 'conflict')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('exact-version API lookup and AWS previews are bounded', async () => {
  const session = createMcpServer().createSession(true);
  const list = await session.dispatch(call(1, 'list_packages'));
  const entries = JSON.parse(list.result.content[0].text);
  const client = entries.find((entry) => entry.name === '@saplings/client');
  const contract = await session.dispatch(
    call(2, 'get_package_contract', { package: client.name, version: client.version }),
  );
  assert.equal(JSON.parse(contract.result.content[0].text).version, client.version);
  const mismatch = await session.dispatch(
    call(3, 'get_package_contract', { package: client.name, version: '0.0.0' }),
  );
  assert.equal(mismatch.result.isError, true);
  const aws = await session.dispatch(call(4, 'generate_aws_infra'));
  const plan = JSON.parse(aws.result.content[0].text);
  assert.ok(plan.files.some((file) => file.path.endsWith('/network.tf')));
  assert.ok(plan.commands.every((command) => !command.includes('apply')));
});

test('official Express transport fails closed without valid credentials', async () => {
  const { createOfficialHttpApp } = await import('../packages/mcp/dist/index.js');
  const token = 'fixture-token-abcdefghijklmnopqrstuvwxyz';
  const listener = createOfficialHttpApp(token).listen(0, '127.0.0.1');
  try {
    if (!listener.listening) await new Promise((resolve) => listener.once('listening', resolve));
    const url = 'http://127.0.0.1:' + listener.address().port + '/mcp';
    const request = {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(initialize),
    };
    assert.equal((await fetch(url, request)).status, 401);
    const denied = await fetch(url, {
      ...request,
      headers: { ...request.headers, authorization: 'Bearer ' + token, origin: 'https://bad.test' },
    });
    assert.equal(denied.status, 403);
    const accepted = await fetch(url, {
      ...request,
      headers: { ...request.headers, authorization: 'Bearer ' + token },
    });
    assert.equal(accepted.status, 200);
    assert.match(await accepted.text(), /saplings-mcp/);
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('host-only quality, templates and plugins are not exposed by default', async () => {
  const defaultSession = createMcpServer().createSession(true);
  assert.equal((await defaultSession.dispatch(call(1, 'run_quality_checks'))).error.code, -32602);
  const session = createMcpServer(undefined, {
    runQualityChecks: async () => ({ status: 'passed' }),
    organizationTemplates: { demo: { files: [], commands: [], notes: [] } },
    plugins: { echo: async (input) => input },
  }).createSession(true);
  const quality = await session.dispatch(call(2, 'run_quality_checks'));
  assert.equal(JSON.parse(quality.result.content[0].text).status, 'passed');
  const invalid = await session.dispatch(call(3, 'run_quality_checks', { root: '/other' }));
  assert.equal(invalid.result.isError, true);
  const plugin = await session.dispatch(
    call(4, 'invoke_host_plugin', { name: 'echo', input: '{"ok":true}' }),
  );
  assert.deepEqual(JSON.parse(plugin.result.content[0].text), { ok: true });
  const template = await session.dispatch(call(5, 'get_organization_template', { name: 'other' }));
  assert.equal(template.result.isError, true);
});

test('Kingsman adapter requires audience, scope and an allowed verified tenant', async () => {
  const { createKingsmanAuthorizer } = await import('../packages/mcp/dist/index.js');
  const authorize = createKingsmanAuthorizer(
    {
      async verifyAccessToken(token, options) {
        assert.deepEqual(options.audiences, ['mcp-client']);
        if (token === 'bad') throw new Error('invalid signature');
        return {
          sub: 'actor',
          tenantId: token === 'cross' ? 'other' : 'tenant',
          scope: token === 'missing' ? 'profile' : 'saplings:mcp',
        };
      },
    },
    'mcp-client',
    ['tenant'],
  );
  assert.deepEqual(await authorize('good'), { actorId: 'actor', tenantId: 'tenant' });
  for (const token of ['bad', 'cross', 'missing']) assert.equal(await authorize(token), undefined);
});

test('CLI quality bundle tool invokes the existing engine on a disposable build', () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-mcp-quality-'));
  try {
    writeFileSync(join(directory, 'index.js'), 'console.log("fixture");');
    const input =
      [initialize, ready, call(2, 'run_quality_checks')].map(JSON.stringify).join('\n') + '\n';
    const output = execFileSync(
      process.execPath,
      ['packages/cli/dist/index.js', 'mcp', '--quality-bundle', directory, '64'],
      { input, encoding: 'utf8', timeout: 10000, maxBuffer: 1024 * 1024 },
    );
    const result = JSON.parse(output.trim().split('\n').map(JSON.parse)[1].result.content[0].text);
    assert.equal(result.status, 'passed');
    assert.equal(result.metrics['bundle.fileCount'].value, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('authorized HTTP uses only the verified principal for snapshot selection', async () => {
  const { createAuthorizedHttpApp, loadSnapshot } = await import('../packages/mcp/dist/index.js');
  const selected = [];
  const listener = createAuthorizedHttpApp({
    authorize: async (token) =>
      token === 'approved' ? { actorId: 'actor-a', tenantId: 'tenant-a' } : undefined,
    snapshotFor: async (principal) => {
      selected.push(principal);
      return loadSnapshot();
    },
  }).listen(0, '127.0.0.1');
  try {
    if (!listener.listening) await new Promise((resolve) => listener.once('listening', resolve));
    const url = 'http://127.0.0.1:' + listener.address().port + '/mcp';
    const request = {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-tenant-id': 'tenant-b',
      },
      body: JSON.stringify(initialize),
    };
    const denied = await fetch(url, {
      ...request,
      headers: { ...request.headers, authorization: 'Bearer rejected' },
    });
    assert.equal(denied.status, 401);
    assert.deepEqual(selected, []);
    const accepted = await fetch(url, {
      ...request,
      headers: { ...request.headers, authorization: 'Bearer approved' },
    });
    assert.equal(accepted.status, 200);
    assert.match(await accepted.text(), /saplings-mcp/);
    assert.deepEqual(selected, [{ actorId: 'actor-a', tenantId: 'tenant-a' }]);
  } finally {
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('declaration snapshots expose exact files without arbitrary filesystem access', async () => {
  const session = createMcpServer().createSession(true);
  const list = await session.dispatch(call(1, 'list_packages'));
  const client = JSON.parse(list.result.content[0].text).find(
    (entry) => entry.name === '@saplings/client',
  );
  assert.equal(Object.hasOwn(client, 'declarationSnapshot'), false);
  const contract = await session.dispatch(
    call(2, 'get_package_contract', { package: client.name, version: client.version }),
  );
  const metadata = JSON.parse(contract.result.content[0].text);
  assert.ok(metadata.declarationFiles.includes('dist/index.d.ts'));
  const args = { package: client.name, version: client.version, path: 'dist/index.d.ts' };
  const declaration = await session.dispatch(call(3, 'get_package_declaration', args));
  const root = JSON.parse(declaration.result.content[0].text);
  assert.equal(
    root.content,
    readFileSync(new URL('../packages/client/dist/index.d.ts', import.meta.url), 'utf8'),
  );
  assert.match(root.content, /export \* from ['"]\.\/client\.js['"]/);
  assert.ok(metadata.declarationFiles.includes('dist/client.d.ts'));
  const module = await session.dispatch(
    call(6, 'get_package_declaration', { ...args, path: 'dist/client.d.ts' }),
  );
  assert.match(JSON.parse(module.result.content[0].text).content, /function createClient\(/);
  const denied = await session.dispatch(
    call(4, 'get_package_declaration', { ...args, path: '../../package.json' }),
  );
  assert.equal(denied.result.isError, true);
  const mismatch = await session.dispatch(
    call(5, 'get_package_declaration', { ...args, version: '0.0.0' }),
  );
  assert.equal(mismatch.result.isError, true);
});

test('generated Node application passes its own smoke test after reviewed materialization', async () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-node-')));
  try {
    const session = createMcpServer().createSession(true);
    const result = await session.dispatch(
      call(1, 'create_application', { name: 'smoke-app', profile: 'node' }),
    );
    const target = join(directory, 'app');
    await applyGenerationPlan(JSON.parse(result.result.content[0].text), target);
    const output = execFileSync(process.execPath, ['--test', 'health.test.mjs'], {
      cwd: target,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.match(output, /pass 1/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
