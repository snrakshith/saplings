# @saplings/ai

Provider-neutral generation orchestration with tenant authorization and budget reservation.

## Usage

```ts
import { createGenerationClient } from '@saplings/ai';

const client = createGenerationClient({ provider, budget, authorize, models: ['approved-model'] });
await client.generate({ tenantId: 'tenant-a', model: 'approved-model', prompt: 'Summarize', maxOutputTokens: 100 });
```

Supply a trusted server-side tenant context and an atomic budget implementation. Provider timeouts are cooperative. Failed or ambiguous requests retain their reservation for reconciliation; do not blindly retry billable operations. The byte-based input bound is not a model tokenizer. Provider-specific adapters, streaming and real cost accounting remain separate requirements.

## Structured output

`generateStructured(request, parse, signal)` parses the provider response as JSON and validates it using the caller's schema function. Usage is settled by `generate` before parsing, so invalid output cannot bypass billing. This does not enable provider-native constrained decoding or automatically retry invalid output.

## OpenAI provider

`createOpenAIProvider({ apiKey })` implements the server-side Responses API transport with a fixed HTTPS endpoint, redirect rejection, bounded response decoding and actual usage extraction. Use it as the provider in `createGenerationClient`; configure authorized models and a durable budget. No live API calls are part of the regression suite. Responses without text may represent refusals or incomplete generation; structured parsing can reject them after usage settlement. Do not expose API credentials to the browser.

## Anthropic, Gemini and Bedrock

createAnthropicProvider({ apiKey }) and createGeminiProvider({ apiKey }) use fixed HTTPS APIs,
bounded responses, cooperative cancellation and actual reported usage. createBedrockProvider(client)
accepts an initialized AWS SDK v3 BedrockRuntime aggregate client with Converse support.
Pass the provider to createGenerationClient with a trusted model allowlist, tenant authorization
and atomic budget. Text only; streaming, tools, provider-native structured decoding and full
currency cost accounting remain separate. No live provider calls are made by the tests.
Gemini includes reported thinking tokens; cached tokens are included in input usage where reported.
The host configures model access, IAM, quotas, client timeouts, and retry policy. Ambiguous calls
must be reconciled before retrying.

## Streaming, tool proposals and cost estimates

The generation client now supports stream(request, signal) and generateWithTools(request, tools,
signal) when the configured provider exposes those capabilities. Anthropic and Gemini use bounded
SSE streams; Bedrock requires an injected ConverseStream-capable client. The client reserves budget
before starting and settles only on confirmed final usage. Cancellation, malformed streams and
ambiguous calls keep reservations for reconciliation. Partial text is provisional, not evidence of
successful settlement. Tool calls are proposals only; the host must validate arguments against the
schema, authorize each action and execute with its own idempotency policy. No tools auto-execute.
The estimateGenerationCost helper uses a host-approved rate card in integer micro-currency units
per million tokens; it rounds up using integer arithmetic. It is an estimate, not a provider bill,
and does not distinguish caching, tier, reasoning or batch prices. Persist rate-card version and
actual usage in the host budget ledger. Live provider/model compatibility and pricing reconciliation
remain required. OpenAI streaming/tool transport is not added by this expansion.

## Integrate a bounded generation workflow

1. Choose a server-owned approved model and provider, then configure authorization and an atomic budget. Enforce tenant scope and request limits before invoking generation.
2. Validate structured results before using them as application data. Treat prompts, responses and tool proposals as untrusted; application code must authorize side effects.
3. Keep provider credentials in the backend. Reconcile uncertain delivery and cost outcomes rather than blindly retrying billable requests.
4. Test denied models, insufficient budget, timeout, malformed structured output and failed provider responses. Verify real usage reporting in a provider sandbox.
