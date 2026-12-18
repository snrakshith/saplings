import assert from 'node:assert/strict';
import { test } from 'vitest';

test('HTTP instrumentation records bounded route metrics once and never logs the request URL', async () => {
  const { createServer } = await import('node:http');
  const { createHttpInstrumentation } = await import('../../observability/dist/http.js');
  const { instrumentRequest, requestRoute, requestContext, getRequestRoute, composeMiddleware } =
    await import('@saplings/middleware');
  const observations = [],
    logs = [],
    spans = [];
  const span = {
    isRecording: () => true,
    spanContext: () => ({ traceId: 'a'.repeat(32) }),
    updateName(name) {
      this.name = name;
    },
    setAttributes(attributes) {
      this.attributes = attributes;
    },
    setStatus() {},
    end() {
      this.ended = true;
      spans.push(this);
    },
  };
  const telemetry = {
    tracer: {
      startActiveSpan(_name, _options, fn) {
        return fn(span);
      },
    },
    meter: {
      createHistogram: () => ({ record: (value, attrs) => observations.push({ value, attrs }) }),
      createCounter: () => ({ add() {} }),
    },
    log: async (entry) => logs.push(entry),
  };
  const instrument = instrumentRequest(
    createHttpInstrumentation({ telemetry, route: getRequestRoute }),
  );
  const second = createHttpInstrumentation({ telemetry, route: getRequestRoute });
  const chain = composeMiddleware(
    requestContext(),
    instrument,
    instrument,
    second,
    requestRoute('/users/:id'),
  );
  const server = createServer((req, res) =>
    chain(req, res, () => {
      res.statusCode = 201;
      res.end('ok');
    }),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await fetch(
      `http://127.0.0.1:${server.address().port}/users/sensitive?token=secret`,
    );
    assert.equal(result.status, 201);
    assert.equal(result.headers.get('x-trace-id'), 'a'.repeat(32));
    await result.text();
    assert.equal(observations.length, 1);
    assert.equal(observations[0].attrs['http.route'], '/users/:id');
    assert.deepEqual(Object.keys(observations[0].attrs).sort(), [
      'http.request.method',
      'http.response.status_code',
      'http.route',
    ]);
    assert.equal(logs[0].fields.request_id, result.headers.get('x-request-id'));
    assert.equal(spans.length, 1);
    assert.ok(spans[0].ended);
    assert.equal(JSON.stringify(logs).includes('secret'), false);
    assert.equal(JSON.stringify(logs).includes('sensitive'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
