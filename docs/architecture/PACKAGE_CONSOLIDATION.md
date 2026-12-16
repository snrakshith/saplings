# Utils, security and SDK package consolidation

The six former workspace packages are removed. This is a greenfield migration: consumers must change imports, not install compatibility packages. The existing source implementations are relocated, not reimplemented.

| Former package | New public entry point | Source |
| --- | --- | --- |
| `@saplings/chance` | `@saplings/utils/chance` | `packages/utils/src/chance` |
| `@saplings/http-errors` | `@saplings/utils/http-errors` | `packages/utils/src/http-errors` |
| `@saplings/security-primitives` | `@saplings/security` (or a dedicated primitive subpath) | `packages/security/src` |
| `@saplings/harbor` | `@saplings/sdk/harbor` | `packages/sdk/src/harbor` |
| `@saplings/kingsman` | `@saplings/sdk/kingsman` | `packages/sdk/src/kingsman` |
| `@saplings/miner` | `@saplings/sdk/miner` | `packages/sdk/src/miner` |
| Miner browser client | `@saplings/sdk/miner/browser` | `packages/sdk/src/miner/browser.ts` |

The 36-package pnpm workspace is now 30 packages (excluding unrelated standalone xlox-ui). A consumer declares only the surviving package in its manifest. Subpath exports are part of that single package, not independently published libraries. Chance and HTTP errors share the same CommonJS implementation for ESM imports and requires. Security primitives retain their Node/browser export conditions; DOMPurify has its dedicated browser-compatible subpath. Miner's browser entry point does not import the server-side SDK facade.

Kingsman and Harbor retain feature-level ownership as SDK modules; all 182 catalog IDs remain stable. Existing database collections, commands and domain behavior are not migrated or renamed by this package refactor. Upstream and module notices remain in the surviving LICENSE files and provenance documentation.

## Verification

- Install with `pnpm install --frozen-lockfile` on the required Node and pnpm versions.
- Run `pnpm run build`, `pnpm run verify:sdk-layout` and `pnpm run consolidation:verify`.
- Run `pnpm exec vitest run --config vitest.config.mts tests/imported-utilities.test.mjs tests/shared-library-root-exports.test.mjs tests/consolidated-package-exports.test.mjs tests/v013.test.mjs tests/v015.test.mjs`.
- Run `pnpm run typecheck:shared`, `pnpm run typecheck:platforms`, and the full CI suite before release.

No previous workspace package alias, forwarding manifest, or separate package publication remains.
