import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createOpenAIProvider } from '../packages/ai/dist/index.js';
import { renderHtmlTemplate } from '../packages/sdk/dist/documents/index.js';
import { Lifecycle } from '../packages/sdk/dist/runtime/reliability.js';

test('OpenAI adapter uses fixed endpoint, disables storage and extracts usage', async () => {
  let captured;
  const provider = createOpenAIProvider({
    apiKey: () => 'fixture',
    fetch: async (url, init) => {
      captured = { url, init };
      return Response.json({
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'hello' }] }],
        usage: { input_tokens: 4, output_tokens: 2 },
      });
    },
  });
  const request = { tenantId: 'a', model: 'approved', prompt: 'hello', maxOutputTokens: 5 };
  const result = await provider.generate(request, new AbortController().signal);
  assert.deepEqual(result, { text: 'hello', inputTokens: 4, outputTokens: 2 });
  assert.equal(captured.url, 'https://api.openai.com/v1/responses');
  assert.equal(captured.init.redirect, 'error');
  assert.equal(JSON.parse(captured.init.body).store, false);
  assert.equal(Object.hasOwn(JSON.parse(captured.init.body), 'tenantId'), false);
});

test('OpenAI adapter rejects oversize responses and never retries HTTP errors', async () => {
  let calls = 0;
  let fail = false;
  const provider = createOpenAIProvider({
    apiKey: () => 'fixture',
    maxResponseBytes: 8,
    fetch: async () => {
      calls++;
      return fail ? new Response('', { status: 429 }) : new Response('0123456789');
    },
  });
  const request = { tenantId: 'a', model: 'approved', prompt: 'hello', maxOutputTokens: 5 };
  const signal = new AbortController().signal;
  await assert.rejects(provider.generate(request, signal), /too large/);
  fail = true;
  await assert.rejects(provider.generate(request, signal), /HTTP 429/);
  assert.equal(calls, 2);
});

test('HTML templates escape values and reject missing, malformed and oversized output', () => {
  assert.equal(renderHtmlTemplate('<p>{{name}}</p>', { name: '<&>' }), '<p>&lt;&amp;&gt;</p>');
  assert.throws(() => renderHtmlTemplate('{{missing}}', {}), /Missing/);
  assert.throws(() => renderHtmlTemplate('{{a.b}}', {}), /Invalid template token/);
  assert.throws(
    () => renderHtmlTemplate('{{name}}', { name: 'é' }, { maxOutputBytes: 1 }),
    /limit/,
  );
});

test('lifecycle closes each resource exactly once and collects synchronous failures', async () => {
  const lifecycle = new Lifecycle();
  let calls = 0;
  lifecycle.register(() => {
    throw Error('broken');
  });
  lifecycle.register(async () => {
    calls++;
  });
  const first = lifecycle.close();
  assert.equal(lifecycle.close(), first);
  assert.equal(lifecycle.ready, false);
  assert.deepEqual(
    (await first).map((result) => result.status),
    ['rejected', 'fulfilled'],
  );
  assert.equal(calls, 1);
});
