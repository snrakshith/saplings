import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { chromium } from 'playwright';
import { createServer as createViteServer } from 'vite';
import { applyGenerationPlan, createMcpServer } from '../dist/index.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const directory = realpathSync(mkdtempSync(join(tmpdir(), 'saplings-scaffold-browser-')));
const ownerToken = randomBytes(32).toString('hex');
const viewerToken = randomBytes(32).toString('hex');
const client = new Client({ name: 'scaffold-browser', version: '1' });
const mcp = createMcpServer();
let api;
let web;
let browser;

function linkPackages(workspace, names, external = []) {
  const modules = join(workspace, 'node_modules');
  mkdirSync(join(modules, '@saplings'), { recursive: true });
  for (const name of names) {
    const directory = join(root, 'packages', name);
    const source = existsSync(directory) ? directory : join(root, 'packages/uikit', name);
    symlinkSync(source, join(modules, '@saplings', name), 'junction');
  }
  for (const name of external)
    symlinkSync(join(root, 'node_modules', name), join(modules, name), 'junction');
}

try {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await mcp.connect(serverTransport);
  await client.connect(clientTransport);
  const result = await client.callTool({
    name: 'create_application',
    arguments: { name: 'browser-project', profile: 'project-management' },
  });
  assert.notEqual(result.isError, true);
  const target = join(directory, 'app');
  await applyGenerationPlan(JSON.parse(result.content[0].text), target);
  const backend = join(target, 'backend');
  const frontend = join(target, 'frontend');
  linkPackages(backend, ['sdk', 'observability']);
  linkPackages(
    frontend,
    ['forms', 'data-grid', 'charts', 'client'],
    ['react', 'react-dom', 'vite'],
  );

  const variables = {
    NODE_ENV: 'development',
    PROJECT_DEMO_OWNER_TOKEN: ownerToken,
    PROJECT_DEMO_VIEWER_TOKEN: viewerToken,
    PROJECT_DEMO_PORT: '0',
  };
  const previous = Object.fromEntries(Object.keys(variables).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, variables);
    ({ server: api } = await import(pathToFileURL(join(backend, 'server.mjs')).href));
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  const apiOrigin = 'http://127.0.0.1:' + api.address().port;
  web = await createViteServer({
    root: frontend,
    server: {
      host: '127.0.0.1',
      port: 0,
      proxy: { '/api': apiOrigin },
      fs: { allow: [frontend, root] },
    },
    logLevel: 'error',
  });
  await web.listen();
  const origin = 'http://127.0.0.1:' + web.httpServer.address().port;
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  async function signIn(token) {
    await page.getByLabel('Access token').fill(token);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  const projectName = 'Scaffold browser project';
  await page.goto(origin);
  await signIn(ownerToken);
  await page.getByText('Tenant: demo-a', { exact: true }).waitFor();
  await page.getByLabel('Project name').fill(projectName);
  await page.getByRole('button', { name: 'Create project' }).click();
  await page.getByRole('cell', { name: projectName, exact: true }).waitFor();
  await page.getByText('projects.created', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Start trial' }).click();
  await page.getByText('trialing', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Send test notification' }).click();
  await page.getByText('Project workspace notification', { exact: true }).waitFor();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(viewerToken);
  await page.getByText('Tenant: demo-b', { exact: true }).waitFor();
  const headers = { authorization: 'Bearer ' + viewerToken };
  const projects = await page.request.get(origin + '/api/projects', { headers });
  assert.deepEqual(await projects.json(), []);
  const messages = await page.request.get(origin + '/api/notifications', { headers });
  assert.deepEqual(await messages.json(), []);
  const denied = await page.request.post(origin + '/api/projects', {
    headers,
    data: { name: 'Denied' },
  });
  assert.equal(denied.status(), 403);
  assert.equal(await page.getByRole('cell', { name: projectName, exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Create project' }).count(), 0);
  assert.equal(await page.getByRole('heading', { name: 'Audit log' }).count(), 0);
  assert.equal(await page.getByText('Project workspace notification', { exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'Verified MCP-generated application in Chromium: projects, audit, trial, notifications and tenant isolation.',
  );
} finally {
  await browser?.close();
  await web?.close();
  if (api) await new Promise((resolve) => api.close(resolve));
  await client.close();
  await mcp.close();
  rmSync(directory, { recursive: true, force: true });
}
