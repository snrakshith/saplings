# Canonical product event examples

Use the existing `@saplings/sdk/miner/browser` client and server-confirmed analytics consent. The Starter Services page includes a consent-gated product activity button.

```ts
import { createMinerClient } from '@saplings/sdk/miner/browser';
const miner = createMinerClient();
async function trackProduct(
  event: 'product.signup.v1' | 'product.active.v1' | 'product.activated.v1',
  operationId: string,
  occurredAt: string,
  consent: boolean,
) {
  if (!consent) return;
  await miner.track(event, { channel: 'web' }, operationId, occurredAt);
}
```

Call signup only after verified account creation; activation only after the application-defined milestone has successfully committed; active only on meaningful product use. These are integration examples, not invented production activity. Use the same stable unique ID and timestamp for retries, and the SDK's normal cookie-based authentication and consent checks. A failed analytics call must not undo a successful business action. No raw subject ID or personal information belongs in properties.
