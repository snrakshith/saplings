import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import express from 'express';
import { createHttpInstrumentation } from '../../observability/dist/http.js';
import {
  requestContext,
  requestRoute,
  getRequestRoute,
  instrumentRequest,
  adoptVerifiedIdentity,
  auditMutation,
  createDrainController,
  createHealthChecks,
  createPolicyTelemetry,
  policyBudget,
  errorHandler,
  json,
} from '@saplings/middleware';
async function server(app, run) {
  const s = createServer(app);
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  try {
    await run('http://127.0.0.1:' + s.address().port);
  } finally {
    s.closeAllConnections();
    await new Promise((resolve) => s.close(resolve));
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function eventually(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await sleep(10);
  }
  assert.ok(predicate());
}
const identity = (req, _res, next) => {
  adoptVerifiedIdentity(req, {
    tenantId: 'tenant-secret',
    userId: 'actor-secret',
    impersonatorId: 'operator-secret',
  });
  next();
};
test('audit required intent precedes action, exact transport outcome and no sensitive request payload', async () => {
  const app = express(),
    events = [];
  let actions = 0;
  app.use(requestContext());
  const audit = auditMutation(
    {
      async intent(e) {
        events.push(['intent', e]);
      },
      async outcome(e) {
        events.push(['outcome', e]);
      },
    },
    { operation: 'projects.update' },
  );
  app.patch('/project/:id', identity, audit, audit, (req, res) => {
    actions++;
    assert.equal(events[0][0], 'intent');
    json(res, 202, { ok: true });
  });
  app.patch('/denied', audit, (_req, res) => json(res, 200, {}));
  app.use(errorHandler());
  await server(app, async (url) => {
    const r = await fetch(url + '/project/secret?token=private', {
      method: 'PATCH',
      headers: { authorization: 'Bearer secret' },
      body: 'secret-body',
    });
    assert.equal(r.status, 202);
    await r.text();
    await eventually(() => events.length === 2);
    assert.equal(events[0][1].eventId, events[1][1].eventId);
    assert.equal(events[0][1].requestId, r.headers.get('x-request-id'));
    assert.equal(events[0][1].impersonatorId, 'operator-secret');
    assert.equal(events[1][1].status, 202);
    assert.equal(events[1][1].outcome, 'completed');
    assert.equal(JSON.stringify(events).includes('secret-body'), false);
    assert.equal(JSON.stringify(events).includes('token='), false);
    assert.equal((await fetch(url + '/denied', { method: 'PATCH' })).status, 401);
    assert.equal(actions, 1);
  });
});
test('audit failures fail closed before mutations; optional audit and outcome delivery failures are observable', async () => {
  const app = express(),
    failures = [];
  let actions = 0;
  for (const mode of ['closed', 'timeout', 'optional', 'outcome']) {
    const hooks = {
      intent: () =>
        mode === 'timeout'
          ? new Promise(() => {})
          : mode === 'outcome'
            ? undefined
            : Promise.reject(Error('provider-secret')),
      outcome: () => Promise.reject(Error('secret')),
    };
    app.post(
      '/' + mode,
      identity,
      auditMutation(hooks, {
        operation: 'operation.' + mode,
        timeoutMs: 30,
        required: mode !== 'optional',
        onDeliveryFailure: (e) => failures.push(e),
      }),
      (_req, res) => {
        actions++;
        json(res, 201, {});
      },
    );
  }
  app.use(errorHandler());
  await server(app, async (url) => {
    for (const mode of ['closed', 'timeout', 'optional', 'outcome']) {
      const r = await fetch(url + '/' + mode, { method: 'POST' });
      assert.equal(r.status, ['closed', 'timeout'].includes(mode) ? 503 : 201);
      assert.equal((await r.text()).includes('secret'), false);
    }
    await eventually(() => failures.length === 5);
    assert.equal(actions, 2);
    assert.equal(JSON.stringify(failures).includes('secret'), false);
  });
});
test('health separates liveness/readiness, bounds probes, prevents overlapping uncooperative work, safely redacts failures', async () => {
  let stalled = 0,
    recover;
  const drain = createDrainController();
  const health = createHealthChecks({
    isReady: drain.isReady,
    timeoutMs: 25,
    probes: [
      {
        name: 'database',
        check: () => {
          stalled++;
          return new Promise((resolve) => {
            recover = resolve;
          });
        },
      },
      {
        name: 'private-provider',
        required: false,
        check: () => {
          throw Error('database://secret');
        },
      },
    ],
  });
  const app = express();
  app.get('/live', health.liveness);
  app.get('/ready', health.readiness);
  app.use(errorHandler());
  await server(app, async (url) => {
    assert.equal((await fetch(url + '/live')).status, 200);
    const first = await fetch(url + '/ready');
    assert.equal(first.status, 503);
    assert.deepEqual(await first.json(), { status: 'not_ready' });
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal((await fetch(url + '/ready')).status, 503);
    assert.equal(stalled, 1);
    assert.ok(health.diagnostics().every((p) => Object.keys(p).length === 3));
    recover(true);
    await sleep(5);
    const pending = fetch(url + '/ready');
    await eventually(() => stalled === 2);
    recover(true);
    assert.equal((await pending).status, 200);
    drain.beginDrain();
    assert.equal((await fetch(url + '/ready')).status, 503);
    assert.equal((await fetch(url + '/live')).status, 200);
    assert.equal(stalled, 2);
  });
});
test('drain rejects new traffic, wait deadline, releases slow and aborted connections exactly once', async () => {
  const controller = createDrainController({ retryAfterSeconds: 2 });
  const app = express();
  let finish;
  app.use(controller.admission, controller.admission);
  app.get('/slow', (_req, res) => {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.write('first');
    finish = () => res.end('last');
  });
  app.get('/abort', (_req, res) => {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.write('first');
  });
  app.use(errorHandler());
  await server(app, async (url) => {
    const aborted = request(url + '/abort', (res) => {
      res.once('data', () => aborted.destroy());
    });
    aborted.on('error', () => {});
    aborted.end();
    const slow = await fetch(url + '/slow');
    await eventually(() => controller.snapshot().active === 1);
    controller.beginDrain();
    assert.equal(controller.isReady(), false);
    const denied = await fetch(url + '/slow');
    assert.equal(denied.status, 503);
    assert.equal(denied.headers.get('retry-after'), '2');
    assert.equal(await controller.waitForIdle(20), false);
    const done = controller.waitForIdle(1000);
    finish();
    assert.equal(await slow.text(), 'firstlast');
    assert.equal(await done, true);
    assert.deepEqual(controller.snapshot(), { draining: true, active: 0 });
  });
});
test('actual Observability HTTP metrics and policy metrics use bounded operation/route labels on failure', async () => {
  const observed = [],
    logs = [],
    spans = [];
  const meter = {
    createCounter: (name) => ({ add: (value, attrs) => observed.push({ name, value, attrs }) }),
    createHistogram: (name) => ({
      record: (value, attrs) => observed.push({ name, value, attrs }),
    }),
  };
  const telemetry = {
    meter,
    tracer: {
      startActiveSpan(_name, _options, fn) {
        return fn({
          isRecording: () => false,
          updateName() {},
          setAttributes() {},
          setStatus(s) {
            spans.push(s);
          },
          end() {},
        });
      },
    },
    log: (entry) => logs.push(entry),
  };
  const observe = createPolicyTelemetry(meter, ['cache.read', 'health.probe']);
  const app = express();
  app.use(
    requestContext(),
    instrumentRequest(createHttpInstrumentation({ telemetry, route: getRequestRoute })),
  );
  app.get('/items/:id', requestRoute('/items/:id'), async (req, res) => {
    const run = policyBudget({ timeoutMs: 20, onPolicyEvent: observe });
    await assert.rejects(run(req, 'cache.read', () => Promise.reject(Error('redis://secret'))));
    await assert.rejects(run(req, 'user-secret', () => new Promise(() => {})));
    json(res, 503, { status: 'unavailable' });
  });
  app.use(errorHandler());
  await server(app, async (url) => {
    assert.equal((await fetch(url + '/items/private-id?token=secret')).status, 503);
    await eventually(() => logs.length === 1);
    assert.ok(
      observed.some((x) => x.attrs.operation === 'cache.read' && x.attrs.outcome === 'error'),
    );
    assert.ok(observed.some((x) => x.attrs.operation === 'other' && x.attrs.outcome === 'timeout'));
    assert.ok(
      observed.some(
        (x) =>
          x.attrs['http.route'] === '/items/:id' && x.attrs['http.response.status_code'] === 503,
      ),
    );
    assert.equal(spans.length, 1);
    assert.equal(JSON.stringify({ observed, logs }).includes('secret'), false);
  });
});

test('audit sends one independently bounded abort outcome when the client disconnects', async () => {
  const app = express(),
    outcomes = [];
  app.post(
    '/abort',
    identity,
    auditMutation(
      {
        intent() {},
        outcome(e, signal) {
          assert.equal(signal.aborted, false);
          outcomes.push(e);
        },
      },
      { operation: 'abort.test' },
    ),
    (_req, res) => {
      res.setHeader('Content-Type', 'application/octet-stream');
      res.write('waiting');
    },
  );
  app.use(errorHandler());
  await server(app, async (url) => {
    const client = request(url + '/abort', { method: 'POST' }, (res) =>
      res.once('data', () => client.destroy()),
    );
    client.on('error', () => {});
    client.end();
    await eventually(() => outcomes.length === 1);
    assert.equal(outcomes[0].status, 499);
    assert.equal(outcomes[0].outcome, 'aborted');
    await sleep(20);
    assert.equal(outcomes.length, 1);
  });
});
