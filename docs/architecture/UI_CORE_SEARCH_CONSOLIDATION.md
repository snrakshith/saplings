# UIKit core and Utils search consolidation

This greenfield migration removes two standalone package manifests and build configurations. Existing implementations are retained inside the surviving workspaces, without deprecated-package aliases or re-export packages.

| Former workspace | Source ownership | Public entry point |
| --- | --- | --- |
| `@saplings/ui-core` | `packages/uikit/src/core` | `@saplings/uikit/core` |
| `@saplings/search` | `packages/utils/src/search` | `@saplings/utils/search` |

The root packages expose the modules as named namespaces (`core` and `search`). Use subpath imports when only one module is needed. Search retains the existing ranking, facet, provider, memory and SQLite interfaces. Core retains design tokens, responsiveness, theming, contrast and component contracts.

Search previously depended on UIkit for debounce and throttle. Their shared implementation now lives at `@saplings/utils/search/timing`; UIkit's current utility surface and search both use it, so the dependency graph is UIkit → Utils and never the reverse. Neither search nor core needs a React renderer to execute its pure functions.

After merging PR #160, this migration reduces the workspace from 26 to 24 package directories including independent xlox-ui (25 to 23 pnpm packages under `packages/`, down from 36 before both migrations). All package manifests, imports, build entry points, type checks, lockfile importers, package documentation and package architecture references affected by the moves must use the surviving owners. License notices remain in the surviving package-level licenses; the old package dossiers are available in Git history.

Podium and SAP's mirrored sources are updated with a narrowly scoped, hash-pinned adaptation. Their original audited snapshot inventory remains unchanged, and the unified migration verification checks all 60 reviewed paths, their original/adapted bytes and the four overlapping intermediate hashes on merged main.

Validation: frozen install, build of the surviving workspaces, consumer and type checks, shared-library tests, package architecture checks, and source integrity verification. CI and release qualification remain separate from local validation.
