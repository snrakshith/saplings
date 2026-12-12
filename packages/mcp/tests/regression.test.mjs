import { test, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  existsSync,
  mkdirSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Client,
  InMemoryTransport,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createMcpServer, applyGenerationPlan, createOfficialHttpApp } from '../dist/index.js';

const clients = [];
const servers = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const server of servers.splice(0)) await server.close();
});
async function connect(options = {}) {
  const server = createMcpServer(undefined, options);
  servers.push(server);
  const client = new Client(
    { name: 'test', version: '1' },
    { versionNegotiation: { mode: 'legacy' } },
  );
  clients.push(client);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return client;
}
const invoke = (client, _id, name, args = {}) => client.callTool({ name, arguments: args });
async function expectToolError(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args }).catch(() => ({ isError: true }));
  assert.equal(result.isError, true);
}
const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  },
};
async function cliClient(args) {
  const cli = fileURLToPath(new URL('../../cli/dist/index.js', import.meta.url));
  const client = new Client({ name: 'test', version: '1' });
  clients.push(client);
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [cli, 'mcp', ...args] }),
  );
  return client;
}

test('generator previews and strict validation never perform filesystem writes', async () => {
  const session = await connect();
  const result = await invoke(session, 1, 'create_application', {
    name: 'my-app',
    profile: 'react',
  });
  const plan = JSON.parse(result.content[0].text);
  assert.ok(plan.files.some((file) => file.path === 'src/main.tsx'));
  assert.match(plan.files.find((file) => file.path === 'src/main.tsx').content, /DataGrid/);
  for (const name of ['../outside', 'bad--name', 'bad-']) {
    const invalid = await invoke(session, 2, 'generate_data_grid', { name });
    assert.equal(invalid.isError, true);
  }
  await expectToolError(session, 'list_packages', { unknown: true });
  await assert.rejects(session.readResource({ uri: 'file:///etc/passwd' }));
});

test('reference generators return bundled files and no arbitrary path access', async () => {
  const session = await connect();
  const helm = await invoke(session, 1, 'generate_helm_chart');
  const preview = JSON.parse(helm.content[0].text);
  assert.ok(preview.files.some((file) => file.path.endsWith('/Chart.yaml')));
  await expectToolError(session, 'configure_auth', { path: '/etc/passwd' });
  const result = await invoke(session, 3, 'analyze_project', {
    manifest: '{"dependencies":{"@saplings/uikit":"0.2.0"}}',
  });
  assert.deepEqual(JSON.parse(result.content[0].text).declared, ['@saplings/uikit']);
});

test('observability preview matches the canonical local examples and never executes commands', async () => {
  const session = await connect();
  const response = await invoke(session, 1, 'generate_observability');
  const plan = JSON.parse(response.content[0].text);
  assert.equal(plan.files.length, 7);
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  for (const file of plan.files) {
    assert.ok(file.path.startsWith('starter/examples/observability/'));
    assert.equal(
      file.content,
      readFileSync(join(root, 'platforms/podium/templates', file.path), 'utf8').replaceAll(
        'platforms/podium/templates/starter/examples/',
        'starter/examples/',
      ),
    );
  }
  const compose = plan.files.find((file) => file.path.endsWith('/compose.yaml')).content;
  assert.match(compose, /GRAFANA_ADMIN_PASSWORD/);
  assert.match(compose, /127\.0\.0\.1/);
  assert.ok(plan.commands.every((command) => command.endsWith('config --quiet')));
  await expectToolError(session, 'generate_observability', { path: '/etc/passwd' });
});

test('business module preview uses server-side authorization', async () => {
  const session = await connect();
  const result = await invoke(session, 1, 'generate_module', { name: 'projects' });
  const plan = JSON.parse(result.content[0].text);
  assert.match(plan.files[0].content, /sdk.authorize/);
  assert.equal(plan.files[0].path, 'src/modules/projects/index.ts');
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
  const session = await connect();
  const list = await invoke(session, 1, 'list_packages');
  const entries = JSON.parse(list.content[0].text);
  const client = entries.find((entry) => entry.name === '@saplings/uikit');
  const contract = await invoke(session, 2, 'get_package_contract', {
    package: client.name,
    version: client.version,
  });
  assert.equal(JSON.parse(contract.content[0].text).version, client.version);
  const mismatch = await invoke(session, 3, 'get_package_contract', {
    package: client.name,
    version: '0.0.0',
  });
  assert.equal(mismatch.isError, true);
  const aws = await invoke(session, 4, 'generate_aws_infra');
  const plan = JSON.parse(aws.content[0].text);
  assert.ok(plan.files.some((file) => file.path.endsWith('/network.tf')));
  assert.ok(plan.commands.every((command) => !command.includes('apply')));
});

test('official Express transport fails closed without valid credentials', async () => {
  const { createOfficialHttpApp } = await import('../dist/index.js');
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

test('Kingsman adapter requires audience, scope and an allowed verified tenant', async () => {
  const { createKingsmanAuthorizer } = await import('../dist/index.js');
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

test('authorized HTTP uses only the verified principal for snapshot selection', async () => {
  const { createAuthorizedHttpApp, loadSnapshot } = await import('../dist/index.js');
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
  const session = await connect();
  const list = await invoke(session, 1, 'list_packages');
  const client = JSON.parse(list.content[0].text).find((entry) => entry.name === '@saplings/uikit');
  assert.equal(Object.hasOwn(client, 'declarationSnapshot'), false);
  const contract = await invoke(session, 2, 'get_package_contract', {
    package: client.name,
    version: client.version,
  });
  const metadata = JSON.parse(contract.content[0].text);
  assert.ok(metadata.declarationFiles.includes('dist/client/index.d.ts'));
  const args = { package: client.name, version: client.version, path: 'dist/client/index.d.ts' };
  const declaration = await invoke(session, 3, 'get_package_declaration', args);
  const root = JSON.parse(declaration.content[0].text);
  assert.equal(
    root.content,
    readFileSync(new URL('../../uikit/dist/client/index.d.ts', import.meta.url), 'utf8'),
  );
  assert.match(root.content, /export \* from ['"]\.\/client\.js['"]/);
  assert.ok(metadata.declarationFiles.includes('dist/client/client.d.ts'));
  const module = await invoke(session, 6, 'get_package_declaration', {
    ...args,
    path: 'dist/client/client.d.ts',
  });
  assert.match(JSON.parse(module.content[0].text).content, /function createClient\(/);
  const denied = await invoke(session, 4, 'get_package_declaration', {
    ...args,
    path: '../../package.json',
  });
  assert.equal(denied.isError, true);
  const mismatch = await invoke(session, 5, 'get_package_declaration', {
    ...args,
    version: '0.0.0',
  });
  assert.equal(mismatch.isError, true);
});

test('generated Node application passes its own smoke test after reviewed materialization', async () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-node-')));
  try {
    const session = await connect();
    const result = await invoke(session, 1, 'create_application', {
      name: 'smoke-app',
      profile: 'node',
    });
    const target = join(directory, 'app');
    await applyGenerationPlan(JSON.parse(result.content[0].text), target);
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

test('SDK registers discovery, prompts, host-only operations and safe telemetry', async () => {
  const plain = await connect();
  const list = (await plain.listTools()).tools;
  assert.equal(
    list.some((tool) => tool.name === 'scan_security'),
    false,
  );
  assert.equal(
    list.some((tool) => tool.name === 'invoke_host_plugin'),
    false,
  );
  assert.ok((await plain.listResources()).resources.some((r) => r.uri === 'saplings://packages'));
  assert.match(
    (await plain.getPrompt({ name: 'security_review', arguments: { goal: 'test' } })).messages[0]
      .content.text,
    /tenant isolation/,
  );
  const events = [];
  let scans = 0;
  const local = await connect({
    confirmMutation: (review) =>
      ['scan_security', 'run_quality_checks', 'invoke_host_plugin'].includes(review.tool),
    scanWorkspace: async () => ({ scannedFiles: ++scans }),
    runQualityChecks: async () => ({ status: 'passed' }),
    organizationTemplates: { demo: { files: [], commands: [], notes: [] } },
    plugins: { echo: async (input) => input },
    onToolEvent: (event) => events.push(event),
  });
  await expectToolError(local, 'scan_security', { root: '/other' });
  assert.equal(scans, 0);
  const result = await invoke(local, 1, 'scan_security');
  assert.deepEqual(JSON.parse(result.content[0].text), { scannedFiles: 1 });
  assert.equal(
    JSON.parse((await invoke(local, 2, 'run_quality_checks')).content[0].text).status,
    'passed',
  );
  assert.deepEqual(
    JSON.parse(
      (await invoke(local, 3, 'invoke_host_plugin', { name: 'echo', input: '{"ok":true}' }))
        .content[0].text,
    ),
    { ok: true },
  );
  await expectToolError(local, 'get_organization_template', { name: 'other' });
  assert.ok(events.some((event) => event.outcome === 'error'));
  assert.ok(
    events.every((event) => Object.keys(event).sort().join(',') === 'durationMs,outcome,tool'),
  );
});

test('default HTTP transport does not expose host-only operations', async () => {
  const token = 'fixture-token-abcdefghijklmnopqrstuvwxyz';
  const listener = createOfficialHttpApp(token).listen(0, '127.0.0.1');
  const client = new Client({ name: 'test', version: '1' });
  try {
    if (!listener.listening) await new Promise((resolve) => listener.once('listening', resolve));
    await client.connect(
      new StreamableHTTPClientTransport(
        new URL('http://127.0.0.1:' + listener.address().port + '/mcp'),
        { requestInit: { headers: { authorization: 'Bearer ' + token } } },
      ),
    );
    assert.equal(
      (await client.listTools()).tools.some((tool) => tool.name === 'run_quality_checks'),
      false,
    );
    await expectToolError(client, 'run_quality_checks');
  } finally {
    await client.close();
    await new Promise((resolve) => listener.close(resolve));
  }
});

test('CLI opt-in source scanning invokes the real scanner', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-mcp-fixture-'));
  try {
    writeFileSync(join(directory, 'package.json'), '{"name":"fixture"}');
    writeFileSync(join(directory, 'example.js'), 'const demo = 1;\n');
    const client = await cliClient(['--scan-root', directory]);
    const report = JSON.parse((await invoke(client, 1, 'scan_security')).content[0].text);
    assert.ok(report.scannedFiles > 0);
    assert.ok(Array.isArray(report.notExecutedScannerIds));
    assert.equal(Object.hasOwn(report, 'root'), false);
    await client.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI opt-in bundle quality invokes the real quality engine', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'saplings-mcp-quality-'));
  try {
    writeFileSync(join(directory, 'index.js'), 'console.log("fixture");');
    const client = await cliClient(['--quality-bundle', directory, '64']);
    const result = JSON.parse((await invoke(client, 1, 'run_quality_checks')).content[0].text);
    assert.equal(result.status, 'passed');
    assert.equal(result.metrics['bundle.fileCount'].value, 1);
    await client.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('canonical scaffold profiles share one discoverable generation contract', async () => {
  const client = await connect();
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const manifest = JSON.parse(
    readFileSync(join(root, 'platforms/podium/templates/starter/scaffolds/manifest.json'), 'utf8'),
  );
  const profiles = JSON.parse((await invoke(client, 1, 'list_scaffolds')).content[0].text);
  assert.deepEqual(
    profiles.map((profile) => profile.id),
    manifest.profiles.map((profile) => profile.id),
  );
  const packages = JSON.parse((await invoke(client, 2, 'list_packages')).content[0].text);
  for (const profile of profiles) {
    assert.ok(profile.previewOnly);
    for (const dependency of profile.packages) {
      assert.equal(
        dependency.version,
        packages.find((pkg) => pkg.name === dependency.name).version,
      );
    }
    const result = await invoke(client, 3, 'create_application', {
      name: 'canonical-app',
      profile: profile.id,
    });
    assert.notEqual(result.isError, true);
    const plan = JSON.parse(result.content[0].text);
    const definition = manifest.profiles.find((entry) => entry.id === profile.id);
    for (const path of definition.files) {
      const canonical = readFileSync(
        join(root, 'platforms/podium/templates', profile.source, path),
        'utf8',
      );
      assert.equal(
        plan.files.find((file) => file.path === path).content,
        canonical.replaceAll('__SAPLINGS_APP_NAME__', 'canonical-app'),
      );
    }
    if (profile.id === 'project-management') {
      const alias = await invoke(client, 4, 'scaffold_project_management', {
        name: 'canonical-app',
      });
      assert.deepEqual(JSON.parse(alias.content[0].text), plan);
    }
  }
  await expectToolError(client, 'create_application', { name: 'canonical-app', profile: '../' });
});

test('scaffolds compose canonical reference bundles without duplicate assets', async () => {
  const client = await connect();
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const args = { name: 'composed-app', profile: 'node' };
  const references = ['quality', 'observability', 'platform'];
  const first = await invoke(client, 1, 'create_application', { ...args, references });
  assert.notEqual(first.isError, true);
  const plan = JSON.parse(first.content[0].text);
  const second = await invoke(client, 2, 'create_application', {
    ...args,
    references: [...references].reverse(),
  });
  assert.deepEqual(JSON.parse(second.content[0].text), plan);
  const paths = plan.files.map((file) => file.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const path of [
    'starter/examples/configs/openapi.yaml',
    'starter/examples/observability/compose.yaml',
    'starter/examples/platform/RealmConfig-full.json',
  ]) {
    assert.equal(
      plan.files.find((file) => file.path === path).content,
      readFileSync(join(root, 'platforms/podium/templates', path), 'utf8').replaceAll(
        'platforms/podium/templates/starter/examples/',
        'starter/examples/',
      ),
    );
  }
  await expectToolError(client, 'create_application', { ...args, references: ['../'] });
  await expectToolError(client, 'create_application', {
    ...args,
    references: ['quality', 'quality'],
  });
});

test('materialized React profiles typecheck and build against the actual workspace packages', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-web-')));
  try {
    const client = await connect();
    for (const profile of ['react', 'project-management']) {
      const result = await invoke(client, 1, 'create_application', { name: 'web-test', profile });
      const target = join(directory, profile);
      await applyGenerationPlan(JSON.parse(result.content[0].text), target);
      const frontend = profile === 'react' ? target : join(target, 'frontend');
      const modules = join(frontend, 'node_modules');
      mkdirSync(join(modules, '@saplings'), { recursive: true });
      mkdirSync(join(modules, '@types'), { recursive: true });
      for (const name of ['uikit', 'data-grid', 'charts']) {
        symlinkSync(join(root, 'packages', name), join(modules, '@saplings', name), 'junction');
      }
      for (const name of ['react', 'react-dom', 'vite', '@types/react', '@types/react-dom']) {
        symlinkSync(join(root, 'node_modules', name), join(modules, name), 'junction');
      }
      execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit'], {
        cwd: frontend,
        encoding: 'utf8',
        timeout: 15000,
      });
      execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build'], {
        cwd: frontend,
        encoding: 'utf8',
        timeout: 15000,
      });
      assert.ok(existsSync(join(frontend, 'dist/index.html')));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60000);

test('project management workflow yields bounded scaffold and real package versions', async () => {
  const client = await connect();
  const result = await client.callTool({
    name: 'scaffold_project_management',
    arguments: { name: 'team-projects' },
  });
  assert.notEqual(result.isError, true);
  const plan = JSON.parse(result.content[0].text);
  const paths = plan.files.map((file) => file.path);
  assert.equal(new Set(paths).size, paths.length);
  for (const path of [
    'backend/projects.mjs',
    'backend/projects.test.mjs',
    'frontend/package.json',
    'docs/capability-evidence.json',
  ]) {
    assert.ok(paths.includes(path));
  }
  const backend = JSON.parse(
    plan.files.find((file) => file.path === 'backend/package.json').content,
  );
  const packages = JSON.parse((await invoke(client, 1, 'list_packages')).content[0].text);
  assert.equal(
    backend.dependencies['@saplings/sdk'],
    packages.find((pkg) => pkg.name === '@saplings/sdk').version,
  );
  assert.ok(plan.notes.some((note) => note.includes('not a complete SaaS')));
  const form = await invoke(client, 2, 'generate_form', { name: 'project' });
  assert.match(JSON.parse(form.content[0].text).files[0].content, /SchemaForm/);
  assert.ok(
    (await client.listPrompts()).prompts.some(
      (prompt) => prompt.name === 'project_management_saas',
    ),
  );
});

test('materialized project backend executes its node test suite', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-backend-')));
  try {
    const client = await connect();
    const result = await invoke(client, 1, 'create_application', {
      name: 'backend-test',
      profile: 'project-management',
    });
    const target = join(directory, 'app');
    await applyGenerationPlan(JSON.parse(result.content[0].text), target);
    const backend = join(target, 'backend');
    const modules = join(backend, 'node_modules', '@saplings');
    mkdirSync(modules, { recursive: true });
    symlinkSync(join(root, 'packages/sdk'), join(modules, 'sdk'), 'junction');
    execFileSync(process.execPath, ['--test'], { cwd: backend, encoding: 'utf8', timeout: 30000 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 45000);

test('generated project API executes tenant-scoped SDK operations over HTTP', async () => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-mcp-project-api-')));
  let server;
  try {
    const session = await connect();
    const result = await invoke(session, 1, 'scaffold_project_management', {
      name: 'team-projects',
    });
    const plan = JSON.parse(result.content[0].text);
    const target = join(directory, 'app');
    await applyGenerationPlan(plan, target);
    const { pathToFileURL } = await import('node:url');
    const { createProjectApi } = await import(
      pathToFileURL(join(target, 'backend/project-api.mjs')).href
    );
    const { createSapling, defineSaplingConfig, StoreRateState } =
      await import('../../sdk/dist/index.js');
    const sdk = createSapling(
      defineSaplingConfig({ app: { id: 'test-projects', environment: 'development' } }),
    );
    const owner = {
      tenantId: 'a',
      actorId: 'owner',
      permissions: [
        'projects:read',
        'projects:write',
        'audit:read',
        'billing:read',
        'billing:write',
        'plans:write',
      ],
    };
    const viewer = { tenantId: 'b', actorId: 'viewer', permissions: ['projects:read'] };
    const planRow = await sdk.billing.createPlan(owner, {
      name: 'Trial',
      priceMinor: 0,
      currency: 'USD',
      features: ['projects'],
    });
    const sharedRateState = new StoreRateState(sdk.store);
    let rateUnavailable = false;
    server = createProjectApi({
      sdk,
      rateState: {
        increment(key, windowMs) {
          if (rateUnavailable) throw Error('Rate store unavailable');
          return sharedRateState.increment(key, windowMs);
        },
      },
      authenticate: async (token) =>
        token === 'owner' ? owner : token === 'viewer' ? viewer : undefined,
      planForTenant: async (tenant) => (tenant === 'a' ? planRow.id : undefined),
      inboxForActor: async () => [],
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    const request = (path, token, method = 'GET', body, key) =>
      fetch(url + path, {
        method,
        headers: {
          authorization: 'Bearer ' + token,
          'x-tenant-id': 'a',
          ...(key ? { 'idempotency-key': key } : {}),
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    assert.equal((await request('/api/projects', 'bad')).status, 401);
    assert.equal(
      (await request('/api/projects', 'viewer', 'POST', { name: 'Denied' })).status,
      403,
    );
    assert.equal(
      (await request('/api/projects', 'owner', 'POST', { name: 'Invalid', tenantId: 'b' })).status,
      400,
    );
    const created = await request('/api/projects', 'owner', 'POST', { name: 'Project A' }, 'one');
    assert.equal(created.status, 201);
    const project = await created.json();
    const replay = await request('/api/projects', 'owner', 'POST', { name: 'Project A' }, 'one');
    assert.equal(replay.status, 201);
    assert.deepEqual(await replay.json(), project);
    assert.equal(
      (await request('/api/projects', 'owner', 'POST', { name: 'Changed' }, 'one')).status,
      409,
    );
    assert.equal((await (await request('/api/projects', 'owner')).json()).length, 1);
    assert.deepEqual(await (await request('/api/projects', 'viewer')).json(), []);
    assert.equal((await request('/api/projects/' + project.id, 'viewer')).status, 404);
    assert.equal((await request('/api/audit', 'viewer')).status, 403);
    assert.ok(
      (await (await request('/api/audit', 'owner')).json()).some(
        (event) => event.action === 'projects.created',
      ),
    );
    const trial = await (await request('/api/billing/trial', 'owner', 'POST')).json();
    assert.equal(trial.status, 'trialing');
    assert.equal(
      (await (await request('/api/billing/trial', 'owner', 'POST')).json()).id,
      trial.id,
    );
    rateUnavailable = true;
    assert.equal((await request('/api/session', 'owner')).status, 503);
    rateUnavailable = false;
    const { createHash } = await import('node:crypto');
    const actorKey =
      'project:actor:' +
      createHash('sha256')
        .update(JSON.stringify(['a', 'owner']))
        .digest('hex');
    const secondRateState = new StoreRateState(sdk.store);
    for (let i = 0; i < 120; i++) await secondRateState.increment(actorKey, 60000);
    const limited = await request('/api/session', 'owner');
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal((await request('/api/session', 'viewer')).status, 200);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('canonical inbox shares bounded tenant and recipient isolation across runtimes', async () => {
  const { createProjectInbox } =
    await import('../../../platforms/podium/templates/starter/scaffolds/project-management/backend/inbox.mjs');
  const { InMemoryStore } = await import('../../sdk/dist/index.js');
  const store = new InMemoryStore();
  const inbox = createProjectInbox(store);
  const send = (tenantId, to, body) =>
    inbox.notifications.send({ tenantId, to, body, channel: 'inapp' });
  for (let index = 0; index < 105; index++) await send('a', 'owner', String(index));
  await send('a', 'viewer', 'same tenant');
  await send('b', 'owner', 'other tenant');
  const reopened = createProjectInbox(store);
  const owner = await reopened.inboxForActor({ tenantId: 'a', actorId: 'owner' });
  assert.equal(owner.length, 100);
  assert.equal(new Set(owner.map((message) => message.id)).size, 100);
  assert.deepEqual(
    owner.map((message) => message.body),
    Array.from({ length: 100 }, (_, index) => String(104 - index)),
  );
  const viewer = await reopened.inboxForActor({ tenantId: 'a', actorId: 'viewer' });
  assert.deepEqual(
    viewer.map((message) => message.body),
    ['same tenant'],
  );
  const other = await reopened.inboxForActor({ tenantId: 'b', actorId: 'owner' });
  assert.deepEqual(
    other.map((message) => message.body),
    ['other tenant'],
  );
  await assert.rejects(
    inbox.notifications.send({ tenantId: 'a', to: 'owner', body: 'external', channel: 'email' }),
  );
});

test('adapter discovery distinguishes planned work and real exported contracts', async () => {
  const session = await connect();
  const result = await invoke(session, 1, 'list_adapters');
  const adapters = JSON.parse(result.content[0].text);
  assert.equal(adapters.length, 25);
  assert.equal(new Set(adapters.map((entry) => entry.id)).size, 25);
  const implemented = JSON.parse(
    (
      await invoke(session, 2, 'get_adapter_contract', {
        id: 'resend',
      })
    ).content[0].text,
  );
  assert.equal(implemented.importPath, '@saplings/adapters/notifications/resend');
  assert.equal(implemented.liveVerified, false);
  const paypal = JSON.parse(
    (
      await invoke(session, 3, 'get_adapter_contract', {
        id: 'paypal',
      })
    ).content[0].text,
  );
  assert.equal(paypal.importPath, '@saplings/adapters/payments/paypal');
  assert.equal(paypal.liveVerified, false);
  await expectToolError(session, 'get_adapter_contract', { id: 'not-a-provider' });
});

test('MCP adapter setup previews exact imports and only recommends visible implemented providers', async () => {
  const client = await connect();
  const plan = JSON.parse(
    (await invoke(client, 1, 'configure_adapter', { id: 'mysql' })).content[0].text,
  );
  assert.equal(plan.previewOnly, true);
  assert.equal(plan.importPath, '@saplings/adapters/database/mysql');
  assert.match(plan.files[0].content, /ConstructorParameters<typeof MySqlStore>/);
  assert.match(plan.files[0].content, /new MySqlStore/);
  assert.deepEqual(plan.hostDependencies, ['mysql2']);
  await expectToolError(client, 'configure_adapter', { id: 'mysql', secret: 'fixture' });
  const stack = JSON.parse(
    (await invoke(client, 2, 'recommend_adapter_stack', { profile: 'portable' })).content[0].text,
  );
  assert.equal(stack.previewOnly, true);
  assert.ok(stack.adapters.some((item) => item.id === 'mysql'));
  assert.ok(stack.adapters.every((item) => item.status === 'implemented'));
});

test('active MCP server rejects unconfirmed execution and enforces operation budget', async () => {
  let calls = 0;
  const denied = await connect({
    plugins: {
      echo: async (input) => {
        calls++;
        return input;
      },
    },
  });
  try {
    await expectToolError(denied, 'invoke_host_plugin', {
      name: 'echo',
      input: '{"confirmed":true}',
    });
    assert.equal(calls, 0);
  } finally {
    await denied.close();
  }
  const reviews = [];
  const allowed = await connect({
    operationBudget: { maxOperations: 2 },
    plugins: {
      echo: async (input) => {
        calls++;
        return input;
      },
    },
    confirmMutation: (review) => {
      reviews.push(review);
      return review.arguments.input === '{"ok":true}';
    },
  });
  try {
    await expectToolError(allowed, 'invoke_host_plugin', {
      name: 'echo',
      input: '{"confirmed":true}',
    });
    assert.equal(calls, 0);
    const result = await invoke(allowed, 2, 'invoke_host_plugin', {
      name: 'echo',
      input: '{"ok":true}',
    });
    assert.deepEqual(JSON.parse(result.content[0].text), { ok: true });
    await expectToolError(allowed, 'invoke_host_plugin', { name: 'echo', input: '{"ok":true}' });
    assert.equal(calls, 1);
    assert.equal(reviews.length, 2);
    assert.match(reviews[1].digest, /^[a-f0-9]{64}$/);
  } finally {
    await allowed.close();
  }
});

test('delivery MCP reads are opt-in, argument-free and host scoped', async () => {
  const defaultSession = await connect();
  assert.equal(
    (await defaultSession.listTools()).tools.some((t) => t.name === 'read_delivery_dashboard'),
    false,
  );
  const session = await connect({
    readDeliveryDashboard: async () => ({ basis: 'operation-journal', counts: [] }),
    readDeliveryInventory: async () => ({ operations: [], nextCursor: null }),
  });
  const tools = (await session.listTools()).tools;
  assert.equal(
    tools.find((t) => t.name === 'read_delivery_dashboard').annotations.readOnlyHint,
    true,
  );
  const dashboard = await invoke(session, 1, 'read_delivery_dashboard');
  assert.equal(JSON.parse(dashboard.content[0].text).basis, 'operation-journal');
  await expectToolError(session, 'read_delivery_dashboard', { tenantId: 'foreign' });
  const inventory = await invoke(session, 2, 'read_delivery_inventory');
  assert.deepEqual(JSON.parse(inventory.content[0].text).operations, []);
});
