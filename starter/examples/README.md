# Starter reference configurations and walkthroughs

Use [Starter](../README.md) as the executable full-stack reference, the owning [packages](../../packages) for implementation and API contracts, and [Storybook](../../sites/storybook) for interactive UI examples. This directory holds reusable reference configurations, not separate product implementations. Start new applications with MCP `list_scaffolds` and `create_application`; source profiles live in [the canonical scaffold library](../scaffolds/README.md).

| Directory | Purpose | Owner and validation |
| --- | --- | --- |
| [observability](observability/README.md) | Shared local telemetry Compose, dashboard, rule and SLO guidance | Observability package and Starter provider-stack CI |
| [configs](configs) | Quality profiles and OpenAPI/ZAP/Lighthouse inputs | Quality contracts and engines; adapt target routes and workloads |
| [custom-suites](custom-suites/README.md) | Executable application-specific contract example | Backend quality custom suite API |
| [platform](platform) | Kingsman realm and Harbor gateway input samples | Kingsman and Harbor configuration contracts |
| [ui-platforms](ui-platforms) | Minimal native and web package consumer snippets | Murph and Murphi UI packages; see Storybook for supported components |

The MCP build embeds an explicit allowlist of reference files; it does not discover or execute arbitrary examples. The project-management generation example is documented in [the MCP package](../../packages/mcp/examples/project-management/README.md). Legacy quality profiles remain compatibility examples, not the preferred setup for new applications. Prefer the current full-stack profile and adapt it for your actual service. The root `sapling.config.ts` consumes the full-stack profile directly: its `/api/items` and `/api/orders` fixtures are implemented by the non-durable local Starter only. Do not point that workload at the durable deployment or a production environment.

Do not add another implementation of a package, a duplicate Starter app, or a separate observability stack here. Keep runtime logic in its owning package and use these references to demonstrate consumption. Local examples are not production certification.

The root `examples` symlink is a temporary compatibility alias for existing checkout commands. All new references and generated configuration paths must use `starter/examples/`. No independent source is maintained at the old path. On platforms without symlink support, use the canonical paths directly.

Use the optional `references` array on MCP `create_application` to compose these assets into a starter preview instead of manually copying them. The `quality` bundle includes its OpenAPI input and chaos manifest; `platform` combines Kingsman and Harbor; `observability` contains the single local telemetry stack. The AWS, Kubernetes and Helm bundles consume their owning infrastructure references. Application profiles remain independently runnable without those optional previews.
