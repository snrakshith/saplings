# api-as-a-service

SDK usage metering, replay protection and a local 1,000-unit quota per tenant.

Generate with `sapling create --template api-as-a-service --path ./my-app --name my-app --confirm`. Run `pnpm install`, `pnpm test`, and `pnpm build` in the generated project. Exact SDK versions are substituted by the generator; use released or locally packed SDK packages.

## Local runtime

Set distinct random 32-character or longer `DEMO_OWNER_TOKEN` and `DEMO_VIEWER_TOKEN` environment variables. Run `pnpm dev`. The API binds to loopback port 3000. Use GET /api/schema, GET /api/records and POST /api/records with a bearer token and stable Idempotency-Key for writes.

## Remaining production work

Externally verified API keys, distributed quota state and outbound webhooks. The local runtime uses an in-memory SDK store and explicit local grants, rejects production mode, and does not integrate live providers. Replace with verified Kingsman authentication, durable database, distributed controls and deployment evidence.
