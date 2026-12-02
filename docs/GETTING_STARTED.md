# Getting started with Saplings

This is the current entry point for the repository. For exact versioned package APIs use the [package inventory](technical-specifications/package-inventory.json) and individual package READMEs.

## Choose your workflow

| Goal | Start here |
| --- | --- |
| Generate a new application | [MCP](../packages/mcp/README.md) and [canonical scaffold profiles](../starter/scaffolds/README.md) |
| Learn the full-stack integration | [Starter](../starter/README.md) and [shared reference examples](../starter/examples) |
| Embed reusable capabilities in an existing app | [SDK](../packages/sdk/README.md), [quickstart](../sites/quickstart.mdx), and [configuration](CONFIGURATION_REFERENCE.md) |
| Configure or inspect a tenant | [Developer Console](../console/README.md) and [capability tracker](CONSOLE_CAPABILITY_ROADMAP.md) |
| Use application adapters | [Adapter hub](../packages/adapters/README.md) and [GraphQL/image migration](../packages/utils/ADAPTER_APP_README.md) |

## Develop from a checkout

Use the repository's [pinned Node version](../.node-version) (26.13.1 at the reviewed baseline) and pnpm 10. Install using the checked-in lockfile.

```bash
pnpm install --frozen-lockfile
pnpm run build:all
pnpm test
pnpm run docs:verify
pnpm run docs:site:check
```

Run the integrated Starter with `pnpm run dev:starter`. In a separate terminal start the built Console with `pnpm run start:console`; open the loopback URL and use the operator token printed locally. Follow the Starter README for persistent stores, migrations, provider configuration, and worker startup. The local configuration is not a production deployment.

## Integrate safely

1. Use the documented package entry points and typed configuration; prefer Kingsman and Harbor over deprecated platform aliases.
2. Configure the host's verified actor and tenant context, resource authorization, bounded parsing, secret references and appropriate durable providers.
3. Register only explicit operations and worker handlers; use idempotency, outbox reconciliation and provider-specific failure handling.
4. Run negative authorization and tenant isolation tests, provider sandbox checks and deployment/recovery drills before production.

See [architecture](HLD.md), [test plan](TEST_PLAN.md), [release validation](RELEASE_VALIDATION.md) and the [documentation guide](README.md).
