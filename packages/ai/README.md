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
