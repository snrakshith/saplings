# Saplings

**TypeScript building blocks for multi-tenant SaaS applications.**

Saplings is a modular toolkit for building, securing, testing and operating applications. Adopt the unified SDK, install an individual npm package, or generate a new application with the CLI and MCP server. Your application owns its business logic, infrastructure, authorization policies and provider credentials.

[Documentation](https://snrakshith.github.io/saplings/) · [SDK quickstart](docs/sites/quickstart.mdx) · [Set up the repository](SETUP.md) · [Architecture](docs/sites/architecture.mdx) · [npm organization](https://www.npmjs.com/org/saplings)

## Choose your starting point

| I want to… | Start here |
| --- | --- |
| Add SaaS services to an existing Node.js application | [SDK](packages/sdk/README.md) |
| Build a new React and Express application | [Starter](platforms/podium/templates/starter/README.md), [scaffolds](platforms/podium/templates/starter/scaffolds/README.md), [MCP](packages/mcp/README.md) |
| Route traffic and enforce ingress policy | [Harbor](packages/harbor/README.md) |
| Manage identity, sessions and OAuth/OIDC flows | [Kingsman](packages/kingsman/README.md) |
| Configure a project and tenant | [Developer Console](platforms/podium/README.md) |
| Adopt UI components or shared utilities | [Package directory](#package-directory), [web Storybook](https://snrakshith.github.io/saplings/storybook/web/), [native Storybook](https://snrakshith.github.io/saplings/storybook/app/) |
| Run application quality checks | [CLI](packages/cli/README.md), [quality guide](docs/sites/quality.mdx) |
| Contribute to Saplings | [SETUP.md](SETUP.md) |

## Quickstart: use the SDK

Use the Node.js version in [.node-version](.node-version). In a separate application:

```bash
mkdir saplings-demo
cd saplings-demo
npm init --yes
npm install @saplings/sdk
```

Save as `quickstart.mts`:

```ts
import { createSapling, defineSaplingConfig, type ActorContext } from '@saplings/sdk';

const sdk = createSapling(defineSaplingConfig({
  app: { id: 'saplings-demo', environment: 'development' },
}));
const actor: ActorContext = {
  tenantId: 'demo',
  actorId: 'user-1',
  permissions: ['projects:write', 'projects:read'],
};
const project = await sdk.projects.create(actor, { name: 'First project' });
console.log((await sdk.projects.get(actor, project.id))?.name);
```

```bash
node quickstart.mts
```

Expected: `First project`. This example uses a synthetic trusted actor and process-local state. In a real API, derive actor and tenant from verified identity, authorize every operation and use durable stores. Never accept client-supplied permissions.

## How the pieces fit together

```text
Browser / mobile app
    |  typed client, React hooks, UI toolkit
    v
Harbor (ingress) ---- Kingsman (identity, tokens, sessions)
    |
Application HTTP API (middleware + resource authorization)
    |
Saplings SDK (tenant-scoped domain operations)
    |
Stores / provider adapters / workers / telemetry

Developer tools: CLI, MCP, Console, quality suites
```

This is a conceptual topology, not a mandatory deployment layout. Harbor and Kingsman can be consumed independently. The SDK is a trusted backend API; it must not be exposed directly to arbitrary clients.

## Package directory

All package names use the `@saplings/` npm scope. Each link opens installation, API usage and integration notes.

### Application platform

[sdk](packages/sdk/README.md) · [harbor](packages/harbor/README.md) · [kingsman](packages/kingsman/README.md) · [middleware](packages/middleware/README.md) · [security](packages/security/README.md) · [adapters](packages/adapters/README.md) · [observability](packages/observability/README.md) · [realtime](packages/sdk/docs/domains/realtime/README.md) · [remote-config](packages/uikit/docs/modules/remote-config/README.md) · [miner](packages/miner/README.md)

### Developer tools

[cli](packages/cli/README.md) · [mcp](packages/mcp/README.md) · [catalog](packages/catalog/README.md) · [testing](packages/testing/README.md)

### Quality

[backend-quality](packages/backend-quality/README.md) · [frontend-quality](packages/frontend-quality/README.md) · [quality-core](packages/quality-core/README.md) · [quality-contracts](packages/quality-contracts/README.md) · [quality-node-diagnostics](packages/quality-node-diagnostics/README.md) · [quality-browser-runtime](packages/quality-browser-runtime/README.md)

### Application toolkit

[uikit](packages/uikit/README.md) · [client](packages/uikit/docs/modules/client/README.md) · [react](packages/uikit/docs/modules/react/README.md) · [hooks](packages/uikit/docs/modules/hooks/README.md) · [forms](packages/uikit/docs/modules/forms/README.md) · [state](packages/uikit/docs/modules/state/README.md) · [validations](packages/uikit/docs/modules/validations/README.md) · [utils](packages/uikit/docs/modules/utils/README.md) · [i18n](packages/uikit/docs/modules/i18n/README.md) · [data-grid](packages/data-grid/README.md) · [charts](packages/charts/README.md) · [search](packages/utils/docs/search/README.md) · [documents](packages/sdk/docs/domains/documents/README.md) · [offline](packages/sdk/docs/domains/offline/README.md) · [ai](packages/ai/README.md) · [collaboration](packages/sdk/docs/domains/collaboration/README.md) · [plugins](packages/plugins/README.md)

### UI foundations

[ui-core](packages/uikit/docs/modules/core/README.md) · [murphi-ui](packages/murphi-ui/README.md) · [murph-appui](packages/murph-appui/README.md) · [icons-core](packages/icons-core/README.md) · [icons-web](packages/icons-web/README.md) · [icons-native](packages/icons-native/README.md)

## Develop the repository

```bash
git clone https://github.com/snrakshith/saplings.git
cd saplings
npm install --global pnpm@10.11.0
pnpm install --frozen-lockfile
pnpm run build:all
pnpm test
```

For the complete local application, durable PostgreSQL stack, developer console, documentation preview, browser tests and troubleshooting, follow [SETUP.md](SETUP.md).

## Repository map

| Path | Purpose |
| --- | --- |
| `packages/` | Reusable TypeScript libraries and npm package references |
| `platforms/podium/templates/starter/` | Runnable full-stack integration reference, scaffold profiles and examples |
| `platforms/podium/templates/` | Canonical starter, shared runtime and three category-specific pnpm monorepo profiles |
| `platforms/podium/` | Local developer onboarding and operations console |
| `docs/sites/` | Published developer guides, architecture and generated package pages |
| `docs/` | Engineering records, feature inventory and release evidence |
| `tests/`, `scripts/` | Automated verification and build tooling |
| [`packages/infra/`](packages/infra/README.md) | Shared infrastructure, Kubernetes/Helm, quality runner and operational scripts |
| `.github/workflows/` | CI, security, documentation and release automation |

## Production readiness

The presence of a capability, adapter, test or configuration is not proof of production qualification. Verify tenant isolation, authentication, resource authorization, persistence, distributed limits, provider callbacks, recovery, telemetry and applicable release gates for your actual deployment. Local fixtures and sandbox providers are not production infrastructure.

Read the [security guide](docs/sites/sdk/security.mdx), [deployment guide](docs/sites/sdk/deployment.mdx), [testing guide](docs/sites/testing.mdx), and [release blockers](docs/technical-specifications/RELEASE_BLOCKERS.md). Run `pnpm run release:preflight` to identify missing prerequisites. Historical release notes remain available in [the previous README](https://github.com/snrakshith/saplings/blob/248d90cd0a3bcc64bf8b4752188006d1f574c48f/README.md) and the engineering records. Harbor and Kingsman supersede the legacy gateway and identity-platform package names; see [migration guidance](docs/architecture/HARBOR_KINGSMAN_MIGRATION.md).

## Contribute and release

Follow [SETUP.md](SETUP.md) for verification commands. Keep package README files authoritative and regenerate the website with `pnpm run docs:site:sync`. Include relevant tests for behavior changes and follow the [Changesets release guide](.changeset/README.md) for published package changes.

See [LICENSE](LICENSE) for licensing; third-party assets retain their applicable notices.

## Siza application

[Siza](apps/siza/README.md) is the consolidated business and domain application, with a shared frontend and public API gateway. It replaces the former Loki application. See the [domain documentation](apps/siza/docs/README.md) for setup and retained documentation.
