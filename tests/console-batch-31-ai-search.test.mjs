import assert from 'node:assert/strict';
import { test } from 'vitest';
import { InMemoryStore } from '../packages/sdk/dist/index.js';
import {
  consoleAI,
  configuredConsoleAI,
} from '../platforms/podium/templates/starter/backend/src/services/console-ai.ts';
import {
  searchDiagnostics,
  searchObservationFresh,
} from '../platforms/podium/templates/starter/backend/src/services/search-diagnostics.ts';
const ctx = { tenantId: 'alpha', actorId: 'reviewer', permissions: ['console:ai:reconcile'] };
const input = { model: 'm', prompt: 'hello', maxOutputTokens: 8, key: 'batch31-request-00001' };
test('IDP-11-037: empty, stale, provider error and timeout observations', async () => {
  const empty = await searchDiagnostics(
    async () => [],
    () => 1000,
  );
  assert.equal(empty.status, 'ok');
  assert.equal(searchObservationFresh(empty, 31000), false);
  const failed = await searchDiagnostics(async () => {
    throw Error('private diagnostic');
  });
  assert.equal(failed.status, 'degraded');
  assert.ok(!JSON.stringify(failed).includes('private'));
  assert.equal(
    (await searchDiagnostics(() => new Promise(() => {}), Date.now, 5)).status,
    'degraded',
  );
});
test('IDP-11-038/039/040/043: scoped catalog, usage and durable budget CAS', async () => {
  const store = new InMemoryStore();
  const opts = {
    models: ['m'],
    monthlyTokens: 100,
    providerId: 'fixture',
    rate: { currency: 'USD', inputMicrosPerMillion: 1000000, outputMicrosPerMillion: 1000000 },
    provider: {
      async generate() {
        return { text: 'ok', inputTokens: 3, outputTokens: 2 };
      },
    },
  };
  const ai = consoleAI(store, opts);
  await ai.reviseBudget(ctx, { expectedRevision: 0, limit: 40 });
  await assert.rejects(ai.reviseBudget(ctx, { expectedRevision: 0, limit: 50 }), /changed/);
  await assert.rejects(
    ai.reviseBudget({ ...ctx, permissions: [] }, { expectedRevision: 1, limit: 50 }),
    /reviewer/,
  );
  await ai.generate(ctx, input);
  const status = await consoleAI(store, opts).status(ctx);
  assert.equal(status.limit, 40);
  assert.equal(status.revision, 1);
  assert.equal(status.catalog[0].provider, 'fixture');
  assert.equal(status.usage.inputTokens, 3);
  assert.equal(status.usage.outputTokens, 2);
  assert.equal(status.usage.estimatedCost.micros, 5);
  assert.equal(status.guardrails.retryAmbiguous, false);
  assert.equal((await ai.status({ ...ctx, tenantId: 'beta' })).usage.completed, 0);
});
test('IDP-11-041/042: timeout retains reservation; compatible pre-dispatch fallback only', async () => {
  let fallback = 0;
  const store = new InMemoryStore();
  const provider = {
    async generate(_request, signal) {
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(Error('timeout')), { once: true }),
      );
    },
  };
  const alt = {
    provider: {
      async generate() {
        fallback++;
        return { text: 'ok', inputTokens: 1, outputTokens: 1 };
      },
    },
    models: ['m'],
    ready: async () => true,
  };
  const ai = consoleAI(store, {
    provider,
    models: ['m'],
    monthlyTokens: 100,
    timeoutMs: 5,
    ready: async () => true,
    fallback: alt,
  });
  await assert.rejects(ai.generate(ctx, input), /ambiguous/);
  assert.equal(fallback, 0);
  assert.equal((await ai.status(ctx)).reserved, 13);
  assert.equal((await ai.status(ctx)).used, 0);
  const next = consoleAI(store, {
    provider,
    models: ['m'],
    monthlyTokens: 100,
    ready: async () => false,
    fallback: alt,
  });
  await next.generate(ctx, { ...input, key: 'batch31-request-00002' });
  assert.equal(fallback, 1);
});

test('IDP-11-042: configured host failover maps reviewed models, never duplicates dispatch, and obeys budget', async () => {
  const env = {
    SAPLINGS_CONSOLE_AI_API_KEY: 'fixture-primary',
    SAPLINGS_CONSOLE_AI_MODELS: 'm,n',
    SAPLINGS_CONSOLE_AI_MONTHLY_TOKENS: '40',
    SAPLINGS_CONSOLE_AI_FALLBACK_PROVIDER: 'anthropic',
    SAPLINGS_CONSOLE_AI_FALLBACK_API_KEY: 'fixture-alt',
    SAPLINGS_CONSOLE_AI_FALLBACK_MODEL_MAP: JSON.stringify({ m: 'fixture-claude' }),
  };
  const store = new InMemoryStore(),
    posts = [];
  let primaryReady = false,
    fail = false,
    alternateReady = true;
  const send = async (url, init) => {
    const origin = new URL(String(url)).origin;
    assert.ok(['https://api.openai.com', 'https://api.anthropic.com'].includes(origin));
    if (init.method === 'GET')
      return new Response(null, {
        status:
          origin === 'https://api.openai.com'
            ? primaryReady
              ? 200
              : 503
            : alternateReady
              ? 200
              : 503,
      });
    const body = JSON.parse(init.body);
    posts.push({ url: String(url), model: body.model });
    if (fail) return new Response(null, { status: 503 });
    return origin === 'https://api.anthropic.com'
      ? Response.json({
          content: [{ type: 'text', text: 'ok' }],
          usage: { input_tokens: 2, output_tokens: 1 },
        })
      : Response.json({
          output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }],
          usage: { input_tokens: 2, output_tokens: 1 },
        });
  };
  const ai = configuredConsoleAI(store, env, send);
  assert.throws(
    () =>
      configuredConsoleAI(
        store,
        { ...env, SAPLINGS_CONSOLE_AI_FALLBACK_MODEL_MAP: '{"bad":"model"}' },
        send,
      ),
    /Invalid AI fallback/,
  );
  await assert.rejects(ai.generate(ctx, { ...input, model: 'n' }), /No compatible/);
  assert.equal((await ai.status(ctx)).reserved, 0);
  await ai.generate(ctx, input);
  assert.deepEqual(posts, [
    { url: 'https://api.anthropic.com/v1/messages', model: 'fixture-claude' },
  ]);
  primaryReady = true;
  fail = true;
  await assert.rejects(ai.generate(ctx, { ...input, key: 'batch31-failover-00002' }), /ambiguous/);
  assert.equal(posts.length, 2);
  assert.equal(posts[1].model, 'm');
  assert.equal(new URL(posts[1].url).origin, 'https://api.openai.com');
  assert.equal((await ai.status(ctx)).reserved, 13);
  await assert.rejects(
    ai.generate(ctx, { ...input, key: 'batch31-failover-00003', maxOutputTokens: 30 }),
    /budget exceeded/,
  );
  assert.equal(posts.length, 2);
  primaryReady = false;
  alternateReady = false;
  await assert.rejects(
    ai.generate(ctx, { ...input, key: 'batch31-failover-00004' }),
    /No compatible/,
  );
  assert.equal((await ai.status(ctx)).reserved, 13);
});
