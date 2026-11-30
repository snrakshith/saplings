import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import {
  createLocalHttpApp,
  getPackageContract,
  loadPackages,
  searchCapabilities,
} from '../packages/mcp/dist/index.js';

describe('Saplings MCP discovery', () => {
  it('resolves exact versions without substituting another version', () => {
    const packages = loadPackages();
    const catalog = packages.find((item) => item.name === '@saplings/catalog');
    expect(catalog).toBeDefined();
    expect(getPackageContract(packages, catalog.name, catalog.version)).toEqual(catalog);
    expect(getPackageContract(packages, catalog.name, '0.0.0')).toBeUndefined();
  });

  it('retains capability limitations and bounds query input', () => {
    expect(searchCapabilities('tenant isolation', 1)).toHaveLength(1);
    expect(searchCapabilities('tenant isolation', 1)[0].limitations).toBeTruthy();
    expect(() => searchCapabilities('')).toThrow();
    expect(() => searchCapabilities('tenant', 51)).toThrow();
  });

  it('rejects non-local origins and serves discovery over loopback', async () => {
    const listener = createLocalHttpApp().listen(0, '127.0.0.1');
    try {
      await once(listener, 'listening');
      const url = 'http://127.0.0.1:' + listener.address().port + '/mcp';
      const request = {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      };
      const blocked = await fetch(url, {
        ...request,
        headers: { ...request.headers, origin: 'https://untrusted.example' },
      });
      expect(blocked.status).toBe(403);
      await blocked.text();
      const response = await fetch(url, request);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('search_capabilities');
    } finally {
      await new Promise((resolve, reject) =>
        listener.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
