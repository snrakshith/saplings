import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createGenerationClient,
  createAnthropicProvider,
  createGeminiProvider,
  createBedrockProvider,
  estimateGenerationCost,
} from '../packages/ai/dist/index.js';

const request = { tenantId: 'a', model: 'approved', prompt: 'Hi', maxOutputTokens: 10 };
const sse = (events) =>
  new Response(events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
function client(provider, settled) {
  return createGenerationClient({
    provider,
    models: ['approved'],
    authorize: () => true,
    budget: {
      reserve: async () => 'reservation',
      settle: async (_id, value) => settled.push(value),
    },
  });
}
test('Anthropic stream settles once only after completed final usage; interrupted stream remains reserved', async () => {
  let complete = true;
  const settled = [];
  const provider = createAnthropicProvider({
    apiKey: () => 'fixture',
    fetch: async () =>
      sse([
        { type: 'message_start', message: { usage: { input_tokens: 2 } } },
        { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } },
        ...(complete
          ? [{ type: 'message_delta', usage: { output_tokens: 1 } }, { type: 'message_stop' }]
          : []),
      ]),
  });
  const ai = client(provider, settled);
  const events = [];
  for await (const event of ai.stream(request)) events.push(event);
  assert.deepEqual(
    events.map((event) => event.type),
    ['text', 'usage'],
  );
  assert.deepEqual(settled, [{ text: 'Hi', inputTokens: 2, outputTokens: 1 }]);
  complete = false;
  await assert.rejects(async () => {
    for await (const _event of ai.stream(request)) {
    }
  });
  assert.equal(settled.length, 1);
});

test('Gemini and Bedrock stream final usage through the same budget contract', async () => {
  const providers = [
    createGeminiProvider({
      apiKey: () => 'fixture',
      fetch: async () =>
        sse([
          {
            candidates: [{ content: { parts: [{ text: 'Hi' }] }, finishReason: 'STOP' }],
            usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 1 },
          },
        ]),
    }),
    createBedrockProvider({
      converse: async () => ({}),
      converseStream: async () => ({
        stream: (async function* () {
          yield { contentBlockDelta: { delta: { text: 'Hi' } } };
          yield { messageStop: {} };
          yield { metadata: { usage: { inputTokens: 2, outputTokens: 1 } } };
        })(),
      }),
    }),
  ];
  for (const provider of providers) {
    const settled = [];
    for await (const _event of client(provider, settled).stream(request)) {
    }
    assert.deepEqual(settled, [{ text: 'Hi', inputTokens: 2, outputTokens: 1 }]);
  }
});

test('tool calls are validated against an allowlist after usage settlement and never executed', async () => {
  const settled = [];
  const provider = createAnthropicProvider({
    apiKey: () => 'fixture',
    fetch: async () =>
      Response.json({
        content: [{ type: 'tool_use', id: 'call-1', name: 'lookup', input: { id: '1' } }],
        usage: { input_tokens: 2, output_tokens: 1 },
      }),
  });
  const ai = client(provider, settled);
  const tools = [{ name: 'lookup', description: 'Lookup', inputSchema: { type: 'object' } }];
  assert.equal((await ai.generateWithTools(request, tools)).toolCalls[0].name, 'lookup');
  await assert.rejects(
    ai.generateWithTools(request, [{ ...tools[0], name: 'other' }]),
    /Invalid tool call/,
  );
  assert.equal(settled.length, 2);
  assert.deepEqual(
    estimateGenerationCost(
      { inputTokens: 1000, outputTokens: 2000 },
      {
        currency: 'USD',
        inputMicrosPerMillion: 1000000,
        outputMicrosPerMillion: 2000000,
      },
    ),
    { currency: 'USD', micros: 5000 },
  );
});
