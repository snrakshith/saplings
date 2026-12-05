# Saplings documentation

This is the single repository documentation directory. The published documentation and Storybook workspace live under `docs/sites/`; generated inventories, design records and evidence remain outside the website export. The reviewed baseline is [main at 0a438a8](https://github.com/snrakshith/saplings/commit/0a438a80752c1805e3ee682a0d920cb8ce9cf1cd), merged 2 December 2026. The root workspace version is 0.17.0, with 42 independently versioned package manifests. These facts are a source inventory, not a production readiness score.

## Maintained documentation

[Published Saplings documentation](https://snrakshith.github.io/saplings/) is the primary entry point. Edit general developer guides in [sites/](sites/README.md), not here. The old root guide paths remain as compatibility links.

| Topic | Canonical source |
| --- | --- |
| Onboarding and application creation | [Quickstart](sites/quickstart.mdx) |
| Product requirements | [PRD](sites/architecture/prd.mdx) |
| System architecture | [HLD](sites/architecture/hld.mdx) |
| Implementation contracts | [LLD](sites/architecture/lld.mdx) |
| SDK reference and configuration | [SDK package README](../packages/sdk/README.md), [configuration](sites/sdk/configuration.mdx) |
| Developer Console | [Capabilities](sites/console.mdx), [operator setup](../console/README.md), [IDP engineering roadmap](CONSOLE_IDP_ROADMAP.md) |
| Provider, security and deployment | [Providers](sites/sdk/providers.mdx), [security](sites/sdk/security.mdx), [deployment](sites/sdk/deployment.mdx) |
| Build, test and release acceptance | [Repository](sites/repository.mdx), [testing](sites/testing.mdx) |

## Sources of truth

| Information | Source |
| --- | --- |
| Current package names, versions, dependencies and public exports | Individual `packages/*/package.json` manifests; [package inventory](technical-specifications/package-inventory.json) is a derived snapshot |
| Original 182 SaaS IDs / actions | [Catalog](saas-features.json), [operations](feature-operations.json), [ownership](architecture/FEATURE_OWNERSHIP_V017.md) |
| Original 41 scanner categories | [Scanner inventory](security-scanners.json) |
| Feature-level specification and acceptance backlog | [Generated index](features/README.md), [manifest](features/manifest.json) |
| Provider integration contracts | [Adapters](../packages/adapters/README.md), [expansion catalog](../packages/adapters/expansion-catalog.json) |
| Application adapters | [Utils migration](../packages/utils/ADAPTER_APP_README.md); the standalone adapter-app package is retired |
| Deployment and runtime configuration | [Starter](../templates/starter/README.md), [OpenTofu](../packages/infra/opentofu), [Helm](../packages/infra/helm), application-owned configuration |
| Release acceptance | Source-bound CI, [release validation](RELEASE_VALIDATION.md) and independent live evidence; historical snapshots do not establish current acceptance |

## Folder ownership and lifecycle

- `sites/`: canonical developer documentation, Mintlify configuration, generated package mirrors and both Storybooks. The site build uses this directory as its root; public routes do not include `docs/sites/`.

- `features/`: generated product, technical and gap triplets; do not duplicate individual API guides. The reconciled manifest has 875 dossiers / 2,625 indexed specification files, including 42 package dossiers.
- `technical-specifications/`: detailed design and versioned engineering records, with a current navigation index.
- `architecture/`: original feature ownership, platform migration and historical specifications.
- `platforms/`: native Harbor and Kingsman product, technical and gap specifications; prefer current package source for exact signatures.
- `quality/` and `ui-platforms/`: historical baselines and specialized reference guides, complemented by the current package READMEs.
- `evidence/`, `readiness/` and `legacy-v01/`: retained historical evidence and design snapshots. Do not rewrite prior test outcomes, source hashes or readiness verdicts as if they were current.
- Root roadmaps: [toolkit roadmap](SAAS_TOOLKIT_ROADMAP.md) and [ADK plan](ADK_DELIVERY_PLAN.md) preserve earlier planning and acceptance criteria; use the readiness assessment and [Console capability guide](sites/console.mdx) for current implementation status.

## Maintenance and review checklist

When a package, API, scaffold or provider changes, update the owning package README, regenerate its site mirror and update affected canonical site guides in the same PR. Refresh derived inventories using the existing scripts and inspect the diff for stale paths and obsolete dossiers. Do not create parallel copies of canonical templates or API guides. Remove duplicate unindexed generated records only after checking active references; keep genuine historical records in Git history or their evidence directory.

```bash
pnpm install --frozen-lockfile
pnpm run build:all
pnpm run technical:evaluate
pnpm run docs:verify
pnpm run docs:site:check
```

Use [build verification](BUILD_VERIFICATION.md) for additional test commands. Generator output and a valid manifest do not validate every declaration or provider. A release may only be promoted after the applicable current source-bound acceptance checks and independent reviews.

## Granular IDP execution checklist

Use the [canonical engineering checklist](CONSOLE_IDP_ENGINEERING_CHECKLIST.md) and [interactive HTML tracker](CONSOLE_IDP_ENGINEERING_CHECKLIST.html) to track individual tasks, estimates, priorities, statuses and evidence. Regenerate the HTML with `node docs/generate-console-idp-checklist.mjs` after changing the Markdown. The original milestone acceptance requirements remain unchanged.
