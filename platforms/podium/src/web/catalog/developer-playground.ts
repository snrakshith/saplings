import { createGenerationClient } from '../../../../../packages/ai/src/index.js';
import { estimateGenerationCost } from '../../../../../packages/ai/src/cost.js';
import { createMemorySearchProvider } from '../../../../../packages/search/src/memory.js';

export async function simulateGeneration(prompt: string, budget: number, maxOutputTokens: number) {
  if (!Number.isSafeInteger(budget) || budget < 1 || budget > 100000)
    throw Error('Enter a budget from 1 to 100000 tokens.');
  let reserved = 0;
  let settled = 0;
  const client = createGenerationClient({
    models: ['fixture'],
    maxPromptBytes: 4096,
    maxOutputTokens: 1024,
    authorize: (tenant, model) => tenant === 'demo' && model === 'fixture',
    budget: {
      async reserve(_tenant, tokens) {
        if (tokens > budget) throw Error('Budget exceeded before provider invocation.');
        reserved = tokens;
        return 'fixture-reservation';
      },
      async settle(_reservation, usage) {
        settled = usage.inputTokens + usage.outputTokens;
      },
    },
    provider: {
      async generate(request) {
        return {
          text: 'Synthetic fixture response',
          inputTokens: new TextEncoder().encode(request.prompt).byteLength,
          outputTokens: Math.min(request.maxOutputTokens, 4),
        };
      },
    },
  });
  const result = await client.generate({
    tenantId: 'demo',
    model: 'fixture',
    prompt,
    maxOutputTokens,
  });
  return {
    ...result,
    reserved,
    settled,
    remaining: budget - settled,
    exampleCost: estimateGenerationCost(result, {
      currency: 'USD',
      inputMicrosPerMillion: 1000000,
      outputMicrosPerMillion: 2000000,
    }),
  };
}

export async function searchFixture(
  query: string,
  includeRestricted: boolean,
): Promise<{
  items: { title: string }[];
  nextCursor?: string;
  facets: Record<string, Record<string, number>>;
}> {
  const index = createMemorySearchProvider<{ title: string }, { tenant: string; admin: boolean }>({
    tenant: (context) => context.tenant,
    authorize: (context, document) => document.id !== 'restricted' || context.admin,
  });
  for (const [id, tenantId, title] of [
    ['public', 'demo', 'Project report'],
    ['restricted', 'demo', 'Restricted report'],
    ['other', 'other-tenant', 'Other tenant report'],
  ]) {
    index.upsert({ id, tenantId, item: { title }, text: [title], facets: { kind: ['report'] } });
  }
  return index.provider.search(
    { tenant: 'demo', admin: includeRestricted },
    { text: query, limit: 20 },
  );
}
