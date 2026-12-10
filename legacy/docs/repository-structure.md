# Repository structure

Siza contains independent applications, product implementations and imported source snapshots. The structure is intentionally not a unified dependency workspace. The root-flat layout supersedes the earlier grouping convention. The [unification plan](../.cursor/plans/unify_sapling_cloud_dac24e26.plan.md) remains a future architecture proposal; this relocation does not implement product promotion or platform integration.

## Where to start

The earlier root flattening moved 35 group entries directly to the root. The utility and validation toolkits have since been consolidated into `react-toolkit/`; categories remain navigation labels only.

- Products: [harbor/](../harbor/), [kingsmen/](../kingsmen/), [krafta/](../krafta/), [loki/](../loki/), [murphui/](../murphui/), [vaulta/](../vaulta/).
- Portfolio: [60a-site/](../60a-site/), [cartiva/](../cartiva/), [forma/](../forma/), [jotly/](../jotly/), [learnova/](../learnova/), [plan.md](../plan.md), [relato/](../relato/), [school-site](../school-site), [school.md](../school.md). The school-site entry remains a Git link.
- Imported snapshots: [atlas-web-intelligence-platform/](../atlas-web-intelligence-platform/), [dbaas-platform/](../dbaas-platform/), [internal-workflow-paas/](../internal-workflow-paas/), [kubera-monorepo/](../kubera-monorepo/), [kubernetes-helm-starter-kit/](../kubernetes-helm-starter-kit/), [mobile-delivery-paas/](../mobile-delivery-paas/), [notification-paas/](../notification-paas/), [pi-platform/](../pi-platform/), [react-toolkit/](../react-toolkit/), [saas-paas-capabilities-monorepo/](../saas-paas-capabilities-monorepo/), [sapling-business-suite/](../sapling-business-suite/), [sapling-cloud/](../sapling-cloud/), [sapling-cms/](../sapling-cms/), [sapling-core/](../sapling-core/), [sapling-governance/](../sapling-governance/).
- [Architecture](architecture.md), [product intelligence](product-intelligence.md), [platform direction](platform-direction.md), and [ecosystem diagram](assets/sapling-ecosystem-platform-architecture.png).

## Root flattening relocation map

The second structural pass removes the three grouping directories. Every immediate child, including both standalone portfolio Markdown files and the school-site Git link, is relocated without changing its contents or name.

| Previous path | Current root entry | Kind |
| --- | --- | --- |
| `imported/Cross_Cutting_Capabilities_A_to_R_PDFs` | [saas-paas-capabilities-monorepo/docs/](../saas-paas-capabilities-monorepo/docs/) | PDF bundle flattened into owning project |
| `imported/app-service` | [Canonical Helm chart](../kubernetes-helm-starter-kit/charts/app-service/) | Redundant root chart retired |
| `imported/atlas-web-intelligence-platform` | [atlas-web-intelligence-platform/](../atlas-web-intelligence-platform/) | Project directory |
| `imported/cpg_kubera_documentation_bundle` | [kubera-monorepo/docs/](../kubera-monorepo/docs/) | PDF bundle flattened into owning project |
| `imported/dbaas-platform` | [dbaas-platform/](../dbaas-platform/) | Project directory |
| `imported/es-toolkit-expanded` | [react-toolkit/src/utils/](../react-toolkit/src/utils/) and [server/](../react-toolkit/src/server/) | Consolidated module |
| `imported/foundation-validation` | [react-toolkit/src/validation/](../react-toolkit/src/validation/) | Consolidated module |
| `imported/internal-workflow-paas` | [internal-workflow-paas/](../internal-workflow-paas/) | Project directory |
| `imported/kubera-monorepo` | [kubera-monorepo/](../kubera-monorepo/) | Project directory |
| `imported/kubernetes-helm-starter-kit` | [kubernetes-helm-starter-kit/](../kubernetes-helm-starter-kit/) | Project directory |
| `imported/mobile-delivery-paas` | [mobile-delivery-paas/](../mobile-delivery-paas/) | Project directory |
| `imported/notification-paas` | [notification-paas/](../notification-paas/) | Project directory |
| `imported/pi-platform` | [pi-platform/](../pi-platform/) | Project directory |
| `imported/react-toolkit` | [react-toolkit/](../react-toolkit/) | Project directory |
| `imported/saas-paas-capabilities-monorepo` | [saas-paas-capabilities-monorepo/](../saas-paas-capabilities-monorepo/) | Project directory |
| `imported/sapling-business-suite` | [sapling-business-suite/](../sapling-business-suite/) | Project directory |
| `imported/sapling-cloud` | [sapling-cloud/](../sapling-cloud/) | Project directory |
| `imported/sapling-cms` | [sapling-cms/](../sapling-cms/) | Project directory |
| `imported/sapling-core` | [sapling-core/](../sapling-core/) | Project directory |
| `imported/sapling-governance` | [sapling-governance/](../sapling-governance/) | Project directory |
| `portfolio/60a-site` | [60a-site/](../60a-site/) | Project directory |
| `portfolio/cartiva` | [cartiva/](../cartiva/) | Project directory |
| `portfolio/forma` | [forma/](../forma/) | Project directory |
| `portfolio/jotly` | [jotly/](../jotly/) | Project directory |
| `portfolio/learnova` | [learnova/](../learnova/) | Project directory |
| `portfolio/plan.md` | [plan.md](../plan.md) | File |
| `portfolio/relato` | [relato/](../relato/) | Project directory |
| `portfolio/school-site` | [school-site](../school-site) | Git link |
| `portfolio/school.md` | [school.md](../school.md) | File |
| `products/harbor` | [harbor/](../harbor/) | Project directory |
| `products/kingsmen` | [kingsmen/](../kingsmen/) | Project directory |
| `products/krafta` | [krafta/](../krafta/) | Project directory |
| `products/loki` | [loki/](../loki/) | Project directory |
| `products/murphui` | [murphui/](../murphui/) | Project directory |
| `products/vaulta` | [vaulta/](../vaulta/) | Project directory |

## Imported snapshot relocation map

Every path below refers to a complete existing Git subtree, reused without modifying its contents. The intermediate outer archive directories contained only the nested project directory and no sibling tracked files. Similar or overlapping projects remain separate.

| Former project root (relative to repository) | New project root | Tracked entries |
| --- | --- | ---: |
| `original/Cross_Cutting_Capabilities_A_to_R_PDFs/` | [`saas-paas-capabilities-monorepo/docs/`](../saas-paas-capabilities-monorepo/docs/) | 18 |
| `original/Product_Intelligence_TypeScript_Monorepo/pi-platform/` | [`pi-platform/`](../pi-platform/) | 25 |
| `original/SaaS_PaaS_TypeScript_18_Packages_Monorepo/saas-paas-capabilities-monorepo/` | [`saas-paas-capabilities-monorepo/`](../saas-paas-capabilities-monorepo/) | 170 |
| `original/app-service-0.1.0/app-service/` | [Canonical Helm chart](../kubernetes-helm-starter-kit/charts/app-service/) (historical duplicate retired) | 13 |
| `original/atlas-web-intelligence-platform/` | [`atlas-web-intelligence-platform/`](../atlas-web-intelligence-platform/) | 25 |
| `original/cpg_kubera_documentation_bundle/` | [`kubera-monorepo/docs/`](../kubera-monorepo/docs/) | 7 |
| `original/dbaas-platform-typescript/dbaas-platform/` | [`dbaas-platform/`](../dbaas-platform/) | 38 |
| `original/es-toolkit-expanded/` | [`react-toolkit/src/utils/`](../react-toolkit/src/utils/) and [`src/server/`](../react-toolkit/src/server/) | 11 |
| `original/foundation-validation/foundation-validation/` | [`react-toolkit/src/validation/`](../react-toolkit/src/validation/) | 15 |
| `original/internal-workflow-paas/` | [`internal-workflow-paas/`](../internal-workflow-paas/) | 36 |
| `original/kubera-typescript-billing-distribution-monorepo/kubera-monorepo/` | [`kubera-monorepo/`](../kubera-monorepo/) | 37 |
| `original/kubernetes-helm-starter-kit/kubernetes-helm-starter-kit/` | [`kubernetes-helm-starter-kit/`](../kubernetes-helm-starter-kit/) | 25 |
| `original/mobile-delivery-paas/mobile-delivery-paas/` | [`mobile-delivery-paas/`](../mobile-delivery-paas/) | 37 |
| `original/notification-paas/` | [`notification-paas/`](../notification-paas/) | 27 |
| `original/react-toolkit-mvp/react-toolkit/` | [`react-toolkit/`](../react-toolkit/) | 41 |
| `original/sapling-business-suite-unified-ui/sapling-business-suite/` | [`sapling-business-suite/`](../sapling-business-suite/) | 143 |
| `original/sapling-cloud-core-services/sapling-core/` | [`sapling-core/`](../sapling-core/) | 22 |
| `original/sapling-cms/sapling-cms/` | [`sapling-cms/`](../sapling-cms/) | 26 |
| `original/sapling-governance/sapling-governance/` | [`sapling-governance/`](../sapling-governance/) | 36 |
| `original/sapling-internal-cloud/sapling-cloud/` | [`sapling-cloud/`](../sapling-cloud/) | 28 |

## Ecosystem documents and assets

| Former path | New path |
| --- | --- |
| `arch.md` | [`docs/architecture.md`](../docs/architecture.md) |
| `p-intelegence.md` | [`docs/product-intelligence.md`](../docs/product-intelligence.md) |
| `pivot.md` | [`docs/platform-direction.md`](../docs/platform-direction.md) |
| `original/Sapling Ecosystem Platform Architecture.png` | [`docs/assets/sapling-ecosystem-platform-architecture.png`](../docs/assets/sapling-ecosystem-platform-architecture.png) |

## Toolkit consolidation

The original utility and validation source, tests, examples, licenses and documentation are maintained in one [React toolkit](../react-toolkit/). See the [consolidation guide](../react-toolkit/docs/CONSOLIDATION.md) for the exact file relocation and public module boundaries. Historical tracked-entry counts above describe the original snapshots, not current package totals.

## Helm chart cleanup

The redundant root `app-service/` chart was explicitly removed. The maintained chart remains at [`kubernetes-helm-starter-kit/charts/app-service/`](../kubernetes-helm-starter-kit/charts/app-service/). All 13 former chart paths exist in the maintained chart; 11 are byte-identical, and the maintained network policy and default values contain corrections. The retired variant remains recoverable from Git history. Use the maintained chart path for deployments.

## Project documentation bundles

The two root-level PDF bundles are relocated directly into the owning monorepos' existing `docs/` directories, with their filenames and binary content unchanged. Kubera receives seven PDF specifications; SaaS/PaaS capabilities receives eighteen A–R PDF briefs. No bundle-named subdirectory is created. The pre-existing SaaS/PaaS `references/` directory contains identical copies of the eighteen briefs and is retained for compatibility; no existing project documents are overwritten.

## Conventions and scope

- Keep project-specific `docs`, source, tests, assets, scripts, manifests, lockfiles and deployment configuration beside their owning project. Do not flatten `apps/` or `packages/` inside standalone workspaces.
- Use lowercase kebab-case for new directory names; imported names are retained where needed for provenance. Avoid adding archive-wrapper directories.
- Do not merge similar implementations or rename npm packages as part of a folder-only change. Future product promotion requires a separate reviewed change.
- Preserve the existing `school-site` Git link and every relocated project subtree. The existing Git link has no root `.gitmodules` mapping in the base tree; that pre-existing condition is outside this relocation.
- Consumers of old absolute or repository-relative paths must use the relocation map. Project-internal paths are unchanged. A full build/test and exhaustive external reference audit are required before claiming runtime compatibility.

## Verification

The move is designed around Git object identity: the snapshot subtrees and original document blobs are reused directly, so tracked files, modes and binary contents are preserved. Only navigation documentation and existing plan path references are edited. No new workspace or dependency changes are introduced. Before merging, review the Git diff and run the relevant project-level tests and build commands in each affected workspace.
