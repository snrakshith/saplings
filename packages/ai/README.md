# @saplings/ai

Provider-neutral generation orchestration with tenant authorization and budget reservation.

## Usage

```ts
import { createGenerationClient } from '@saplings/ai';

const client = createGenerationClient({ provider, budget, authorize, models: ['approved-model'] });
await client.generate({ tenantId: 'tenant-a', model: 'approved-model', prompt: 'Summarize', maxOutputTokens: 100 });
```

Supply a trusted server-side tenant context and an atomic budget implementation. Provider timeouts are cooperative. Failed or ambiguous requests retain their reservation for reconciliation; do not blindly retry billable operations. The byte-based input bound is not a model tokenizer. Provider-specific adapters, streaming, output schemas and real cost accounting remain separate requirements.
