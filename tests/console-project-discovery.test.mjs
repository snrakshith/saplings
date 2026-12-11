import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import express from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';
import { authorizeConsole } from '../platforms/podium/src/server/middleware/access.ts';
import { consoleRateLimit } from '../platforms/podium/src/server/middleware/rate-limit.ts';
import { projectRoutes } from '../platforms/podium/src/server/routes/projects.ts';

test('project listing remains available when starter discovery fails', async () => {
  const app = express();
  const token = 'local-discovery-test-token-not-a-secret';
  const ingress = new RateLimiterMemory({ points: 3, duration: 60 });
  app.use(async (req, res, next) => {
    try {
      await ingress.consume(req.ip);
    } catch {
      res.set('Retry-After', '60').sendStatus(429);
      return;
    }
    next();
  });
  app.use(consoleRateLimit(2), authorizeConsole(token));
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
    const url = `http://127.0.0.1:${server.address().port}/projects`;
    assert.equal((await fetch(url)).status, 401);
    const limited = await fetch(url, { headers: { authorization: 'Bearer ' + token } });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.equal(warning.mock.calls.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    warning.mockRestore();
  }
});
