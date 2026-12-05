# Batch 15 runtime provider first increment

The existing SDK logical and managed lifecycle services are reused. The mock fixture is opt-in, local only, and uses the existing durable SQLiteStore adapter at <console-db>.tenant-fixture.sqlite. Never use that fixture for live operations.

Configure either SAPLINGS_CONSOLE_MOCK_TENANTS=1 or SAPLINGS_CONSOLE_TENANT_RUNTIME_TARGETS, not both. The latter is a JSON array of exact host-owned bindings:
```json
[{"target":{"projectId":"alpha","tenantId":"north","environment":"development"},"origin":"https://runtime.example.invalid","credentialEnv":"SAPLINGS_RUNTIME_ALPHA"}]
```
The host supplies a credential in the referenced environment variable. Do not use an actual credential in documentation or source. The transport sends POST /api/runtime/tenant-lifecycle with {target, actor, request} and host bearer authentication; it accepts an exact {target, record} response. Record is null for status only or contains name, region, status and positive revision. The provider must independently authenticate the host credential, authorize actor and exact scope, enforce atomic provisioning uniqueness and revision CAS, and provide authoritative reads (null means no committed or still-in-flight provisioning). No runtime endpoint or live host is delivered in this increment. Managed lifecycle options are rejected by the live adapter until a managed provider is available. A timeout is unknown; refresh authoritative status before retrying. Never interpret an unavailable runtime as not provisioned.

The directory loads a bounded 20-tenant page with at most four tenant queries in flight and separates draft and observed runtime. Runtime tenant mutations require admin/operator and existing scope checks.

Targeted tests:
```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-15-runtime.test.mjs tests/console-batch-15-durable.test.mjs tests/console-runtime-tenant.test.mjs
```
