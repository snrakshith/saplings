import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient } from '../packages/uikit/dist/client/index.js';
import { MultiLineChart } from '../packages/charts/dist/index.js';

test('pre-aborted requests skip dynamic credentials and fetch', async () => {
  let calls = 0;
  const client = createClient({
    baseUrl: 'https://app.test',
    getHeaders: () => {
      calls++;
      return {};
    },
    fetch: async () => {
      calls++;
      return new Response('{}');
    },
  });
  const abort = new AbortController();
  abort.abort(new Error('cancelled'));
  await assert.rejects(
    client.request({ method: 'GET', path: '/', parse: (x) => x }, undefined, abort.signal),
    /cancelled/,
  );
  assert.equal(calls, 0);
});

test('HTTP errors discard unread bodies without replacing ClientError', async () => {
  let cancelled = false;
  const client = createClient({
    baseUrl: 'https://app.test',
    fetch: async () =>
      new Response(
        new ReadableStream({
          cancel() {
            cancelled = true;
          },
        }),
        { status: 403 },
      ),
  });
  await assert.rejects(client.request({ method: 'GET', path: '/', parse: (x) => x }, undefined), {
    status: 403,
  });
  assert.equal(cancelled, true);
});

test('multi-series chart renders signed values, legend and accessible data', () => {
  const props = {
    title: 'Revenue',
    labels: ['Jan', 'Feb'],
    series: [
      { id: 'a', label: 'Actual', values: [-5, 10] },
      { id: 'b', label: 'Forecast', values: [0, 12] },
    ],
  };
  const html = renderToStaticMarkup(createElement(MultiLineChart, props));
  assert.match(html, /Series legend/);
  assert.match(html, /Revenue values/);
  assert.match(html, /<td>-5<\/td>/);
  assert.equal((html.match(/<polyline/g) ?? []).length, 2);
  assert.throws(
    () =>
      renderToStaticMarkup(
        createElement(MultiLineChart, {
          ...props,
          series: [{ id: 'a', label: 'Bad', values: [1] }],
        }),
      ),
    /Invalid multi-series/,
  );
});
