# @saplings/middleware

Compose Node HTTP middleware for correlation IDs, authentication, validation, caching, and request limits.

## Install

```bash
npm install @saplings/middleware @saplings/validations
```

## Quick start

```ts
import { correlationId, requireAuth, validate } from '@saplings/middleware';
import { z } from '@saplings/validations';

const createProjectMiddleware = [
  correlationId(),
  requireAuth(),
  validate({ body: z.object({ name: z.string().min(1).max(80) }) }),
];
```

## API and integration

- Mount bounded parsing and trusted authentication before the protected middleware. `requireAuth()` expects a populated server-side Sapling context.
- `validate(schemas)` calls `safeParseAsync` and places validated values in `req.validated`. Install your error middleware after the routes.
- `createMiddleware(config?)` constructs middleware from configuration. In-memory cache and idempotency stores are local process state. Use an appropriate shared implementation for multiple replicas.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/FOUNDATION_PACKAGES.md) for configuration and operational details.

## Verified gateway identity

`requireGatewayAssertion({ verify, rawBody })` integrates the Harbor assertion verifier before authorization. Capture the exact bounded request bytes, including an empty byte array for empty requests. Mount before route authorization and supply a shared atomic nonce store to the verifier. Only the verified tenant and subject are assigned; load roles and permissions separately. Missing or invalid assertions and verifier errors fail closed.

## Compose a protected route

1. Apply correlation IDs and bounded parsing at the edge. When using Harbor signed assertions, preserve exact bytes before parsing and verify the assertion before loading permissions.
2. Mount requireAuth only after trusted identity middleware, then perform schema validation and resource authorization. Use req.validated instead of the original untrusted input.
3. Keep raw callback bytes for signed webhooks; install centralized error mapping after routes. Do not return tokens, stack traces or provider secrets in HTTP errors.
4. Exercise malformed bodies, missing context, wrong tenant, invalid assertion, replay, oversized requests and cross-replica idempotency. In-memory stores are only local fixtures.
