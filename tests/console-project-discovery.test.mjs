import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import express from 'express';
import { authorizeConsole } from '../console/src/server/middleware/access.ts';
import { projectRoutes } from '../console/src/server/routes/projects.ts';

test('project listing remains available when starter discovery fails', async () => {
  const app = express();
  const token = 'local-discovery-test-token-not-a-secret';
  app.use(authorizeConsole(token));
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  app.use(
    projectRoutes({ projects: () => [{ id: 'existing' }] }, async () => {
      throw Error('unavailable');
    }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/projects`, {
      headers: { authorization: 'Bearer ' + token },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ id: 'existing' }]);
    assert.equal(warning.mock.calls.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    warning.mockRestore();
  }
});
