import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { createMcpServer } from '../dist/index.js';

async function until(check, ms = 4000) {
  const deadline = Date.now() + ms;
  do {
    if (await check()) return;
    await delay(25);
  } while (Date.now() < deadline);
  throw Error('Timed out waiting for server-side cancellation');
}
test('MCP v2 forwards transport cancellation to a running host callback', async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client(
    { name: 'cancellation-test', version: '1' },
    { versionNegotiation: { mode: 'legacy' } },
  );
  let started = false,
    stopped = false;
  const server = createMcpServer(undefined, {
    confirmMutation: () => true,
    operationBudget: { timeoutMs: 15000, maxConcurrent: 1, maxOperations: 3 },
    plugins: {
      wait: async (_input, signal) => {
        started = true;
        try {
          await delay(12000, undefined, { signal });
          return 'late';
        } finally {
          stopped = true;
        }
      },
      echo: async (input) => input,
    },
  });
  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const controller = new AbortController();
    const call = client.callTool(
      { name: 'invoke_host_plugin', arguments: { name: 'wait', input: '{}' } },
      { signal: controller.signal },
    );
    const rejected = assert.rejects(call);
    await until(() => started);
    controller.abort('test cancellation');
    await rejected;
    await until(() => stopped);
    const result = await client.callTool({
      name: 'invoke_host_plugin',
      arguments: { name: 'echo', input: '{"ok":true}' },
    });
    assert.equal(result.isError !== true, true);
    assert.deepEqual(JSON.parse(result.content[0].text), { ok: true });
  } finally {
    await client.close();
    await server.close();
  }
}, 20000);

test('actual stdio cancellation terminates isolated worker before its deadline', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saplings-mcp-cancel-'));
  const marker = join(root, 'worker-pid'),
    host = join(root, 'host.mjs'),
    entry = join(root, 'server.mjs');
  const client = new Client(
    { name: 'stdio-cancellation-test', version: '1' },
    { versionNegotiation: { mode: 'legacy' } },
  );
  try {
    await writeFile(
      host,
      "import {writeFileSync} from 'node:fs';\nexport function block(){writeFileSync(" +
        JSON.stringify(marker) +
        ',String(process.pid));while(true){}}\n',
    );
    const serverModule = new URL('../dist/index.js', import.meta.url).href;
    await writeFile(
      entry,
      'import {serveStdio} from ' +
        JSON.stringify(serverModule) +
        ';\nawait serveStdio({confirmMutation:()=>true,operationBudget:{timeoutMs:15000,maxConcurrent:1,maxOperations:4},isolatedHost:{plugins:{block:{module:new URL(' +
        JSON.stringify(pathToFileURL(host).href) +
        "),exportName:'block',timeoutMs:15000}}},plugins:{echo:async value=>value}});\n",
    );
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry] }));
    const controller = new AbortController();
    const call = client.callTool(
      { name: 'invoke_host_plugin', arguments: { name: 'block', input: '{}' } },
      { signal: controller.signal },
    );
    const rejected = assert.rejects(call);
    let pid;
    await until(async () => {
      try {
        pid = Number(await readFile(marker, 'utf8'));
        return Number.isInteger(pid) && pid > 1;
      } catch {
        return false;
      }
    });
    controller.abort('stop isolated worker');
    await rejected;
    await until(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch (error) {
        return error.code === 'ESRCH';
      }
    });
    const result = await client.callTool({
      name: 'invoke_host_plugin',
      arguments: { name: 'echo', input: '{"ok":true}' },
    });
    assert.equal(result.isError !== true, true);
    assert.deepEqual(JSON.parse(result.content[0].text), { ok: true });
  } finally {
    await client.close();
    await rm(root, { recursive: true, force: true });
  }
}, 20000);
