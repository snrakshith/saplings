import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createGenerationClient } from '../packages/ai/dist/index.js';
import { DataGrid } from '../packages/data-grid/dist/index.js';

test('structured generation validates JSON after recording provider usage', async () => {
  const settlements = [];
  let output = '{"count":2}';
  const client = createGenerationClient({
    models: ['model'],
    authorize: () => true,
    provider: {
      generate: async () => ({ text: output, inputTokens: 1, outputTokens: 4 }),
    },
    budget: {
      reserve: async () => 'reservation',
      settle: async (_id, usage) => settlements.push(usage),
    },
  });
  const request = { tenantId: 'a', model: 'model', prompt: 'count', maxOutputTokens: 10 };
  const parse = (value) => {
    if (!Number.isInteger(value?.count)) throw Error('Invalid count');
    return value.count;
  };
  assert.equal((await client.generateStructured(request, parse)).value, 2);
  output = '{"count":"wrong"}';
  await assert.rejects(client.generateStructured(request, parse), /Invalid count/);
  output = 'not JSON';
  await assert.rejects(client.generateStructured(request, parse), SyntaxError);
  assert.equal(settlements.length, 3);
});

test('hidden columns omit headers and render callbacks', () => {
  let called = false;
  const html = renderToStaticMarkup(
    createElement(DataGrid, {
      caption: 'Members',
      rows: [{ id: 'a', name: 'Ada' }],
      rowKey: (row) => row.id,
      columns: [
        { id: 'name', header: 'Name', render: (row) => row.name },
        {
          id: 'internal',
          header: 'Internal',
          render: () => {
            called = true;
            return 'Internal value';
          },
        },
      ],
      hiddenColumnIds: new Set(['internal']),
    }),
  );
  assert.match(html, /Ada/);
  assert.doesNotMatch(html, /Internal/);
  assert.equal(called, false);
});
