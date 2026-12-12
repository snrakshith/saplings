# Documentation cleanup audit — 12 December 2026

## Scope and baseline

PR [#147](https://github.com/snrakshith/saplings/pull/147), main at [dd8d8c5](https://github.com/snrakshith/saplings/commit/dd8d8c5b023f69317d8ca30128869446d1acfb8e), first cleanup commit [cbf250a](https://github.com/snrakshith/saplings/commit/cbf250ad8c72e5bfce0f340987155a6f226c04b4). Main had 3,504 files under docs/, including 61 direct files. This audit is source-tree based, not a checkout build or content review of every file.

## Confirmed retirement

The first commit removed CI_WORKFLOW_POLICY.md (superseded triggers) and verification-results.txt (v0.4 transcript); both are linked at the immutable main baseline in [the index](README.md). No additional historical records are deleted in this iteration because inbound-reference search remains incomplete. The branch remains draft pending validation.

## Compatibility guides

All nine files are redirects with maintained destinations, not independent specifications. Before removing them, confirm that repository-relative links, absolute GitHub main links, generated mirrors, scripts and navigation consumers have migrated. GitHub code search is incomplete and a local checkout could not be retrieved (DNS resolution failed); absence of search hits is not proof of no references.

| Compatibility file | Canonical replacement |
| --- | --- |
| GETTING_STARTED.md | sites/quickstart.mdx |
| PRD.md | sites/architecture/prd.mdx |
| HLD.md | sites/architecture/hld.mdx |
| LLD.md | sites/architecture/lld.mdx |
| SDK_API.md | sites/packages/sdk.mdx |
| CONFIGURATION_REFERENCE.md | sites/sdk/configuration.mdx |
| PROVIDER_MATRIX.md | sites/sdk/providers.mdx |
| SECURITY_DESIGN.md | sites/sdk/security.mdx |
| TEST_PLAN.md | sites/testing.mdx |

## Podium and historical IDP ownership

- [Canonical IDP task checklist](CONSOLE_IDP_ENGINEERING_CHECKLIST.md): original 668-task scope. HTML projection and generator remain in place (CI explicitly invokes the generator).
- [Frozen batch assignments](CONSOLE_IDP_ENGINEERING_BATCHES.md): original allocation, not an independent current-status tracker. [Execution backlog](CONSOLE_IDP_BATCH_PENDING_BACKLOG.md): recorded reconciliation, not independently current runtime acceptance.
- [Pending metrics](CONSOLE_IDP_PENDING_METRICS.md) and [PR98 audit](CONSOLE_IDP_PR98_AUDIT.md): historical checkpoint records; headers now distinguish them from current development.
- [Podium batch archive](../platforms/podium/docs/BATCHES.md): historical acceptance and handoff. [Podium delivery roadmap](../platforms/podium/docs/FLOW-ALTAIR-ROADMAP.md): separate 180-task Flow/Altair scope; not a substitute for the original 668 tasks.
- Retain [project self-service parked requirements](project-self-serve-parked.md) and active governance, deployment contracts, SOPs and independent release evidence. Do not merge denominators or remove open acceptance criteria.
- [Console capability roadmap](CONSOLE_CAPABILITY_ROADMAP.md), [backend quality baseline](BACKEND_QUALITY.md), [backend quality design](BACKEND_QUALITY_HLD.md), [build verification](BUILD_VERIFICATION.md), [ADK plan](ADK_DELIVERY_PLAN.md) and [toolkit roadmap](SAAS_TOOLKIT_ROADMAP.md): historical or mixed records; retain until unique requirements and inbound references are reconciled. The legacy-v01 index now explicitly marks the 14-file folder as historical; technical-specifications index distinguishes the derived inventory from current source.

## Generated feature specification audit

Compared the parsed [manifest](features/manifest.json) to the complete recursive Git tree at the first cleanup commit. Source paths were tested after stripping trailing line numbers; existence is not proof of semantic equivalence.

| Metric | Count |
| --- | ---: |
| Manifest dossier records | 890 |
| Expected / existing indexed triplet files | 2,670 / 2,670 |
| Missing triplet files | 0 |
| Unindexed triplet files | 0 |
| Dossiers with at least one missing source reference | 471 |
| Missing source-reference occurrences | 940 |
| Distinct missing source paths (without line numbers) | 79 |
| Package dossiers | 57 |
| Current packages/*/package.json manifests | 33 |
| Package dossiers referring to absent manifests | 28 |
| Present package manifests not listed by those dossiers | 4 |

Affected records by group: utilities 345; react-hooks 31; validation-native 40; realtime 24; providers 2; packages 28; validation-compat 1. The 4 currently unlisted package manifests are infra, types, uikit and xlox-ui. The 28 absent manifest references include the former client, collaboration, documents, forms, hooks, i18n, offline, react, realtime, remote-config, state, utils, validations, tenancy, billing, metering, entitlements, workflows, webhooks, notifications, governance, authorization, storage, data-exchange, branding, growth, support and reporting packages.

Do not delete 471 affected dossiers: the metadata is stale, not evidence the functionality or acceptance requirement disappeared. Resolve ownership by checking current exports, declarations and tests in SDK/UIkit and other owning packages, refresh the underlying inventory and generator inputs, preserve original acceptance text and IDs, then regenerate and review the output. The verifier checks package count and source existence, so the observed tree/manifest mismatch is a static blocker independently of the unavailable local build.

## Merge qualification

On an actual checkout of the PR head, run:

```bash
git grep -n -I -e 'CI_WORKFLOW_POLICY.md' -e 'verification-results.txt' -- .
git grep -n -I -E 'GETTING_STARTED\.md|PRD\.md|HLD\.md|LLD\.md|SDK_API\.md|CONFIGURATION_REFERENCE\.md|PROVIDER_MATRIX\.md|SECURITY_DESIGN\.md|TEST_PLAN\.md' -- .
pnpm run docs:verify
pnpm run docs:site:check
```

Resolve root-path consumers rather than deleting similarly named nested PRDs/HLDs. Commit-pinned historical references are intentional. Review all generated changes before removal, run the documentation website build, and verify links. Automatic PR CI is paused; no successful checkout validation is claimed. No workflow configuration or application source was changed.

## Batches 1–4: package and source-path reconciliation

The 33 actual package manifests were read at PR head 45308d233eacc28ba6238a4276d14bb417e1f417. Rebuilt package inventory and package-level triplets from their current names, versions, exports and dependency maps. The private xlox-ui workspace is inventoried but not a published npm guide. Archived all 28 retired standalone package triplets (84 files) by exact original Git blob SHA in [historical archive at commit 903e5f1](https://github.com/snrakshith/saplings/tree/903e5f19048185c9dc653b0da2635882b7f3594a/docs/evidence/retired-package-dossiers); preserve their original acceptance requirements, not their obsolete standalone build targets. The original commit remains recoverable. Four missing active package triplets were created; the other 29 were refreshed.

The active manifest now has 866 dossiers (2,598 triplet files), down from 890 because 28 historical package entries were replaced by four current entries. All 443 affected non-package records retain their ID and acceptance text. Their 884 obsolete source-reference occurrences are replaced with current paths verified against the Git tree; old declaration line offsets are deliberately not reused. The 56 other missing occurrences belonged to retired package records. The manifest flags all 443 source-reconciled records as pending declaration regeneration, not complete content verification.

Updated the declaration generator to scan UIkit utilities/hooks/native validation and SDK realtime source, retain stable historical IDs, restore migrated image/GraphQL provider declarations, derive the package inventory from live manifests, reject missing sources or unexplained prior dossier loss before writing, and distinguish private workspace acceptance. The verifier now checks live package metadata, orphan triplets, source reconciliation flags and technical-source sections. Full AST-based regeneration and site mirror validation remain checkout-dependent. Run `pnpm run docs:features`, inspect all changes (including any newly discovered declarations), then `pnpm run docs:verify` and `pnpm run docs:site:sync` / `pnpm run docs:site:check`. Do not remove a stable ID merely to make a check pass. No application code or workflow changes.

### Static post-change validation

At commit [8cd18ec](https://github.com/snrakshith/saplings/commit/8cd18ecc9b58fc8b383f32df6851d6fa96aee55a) the complete Git tree and manifests were compared: 866 active dossiers, 2,598 expected and present triplet files, zero missing or unindexed triplet files, zero missing source paths, 33 active package manifests and 33 package dossier/inventory entries. All 84 archived document blob hashes matched their originals. Root and feature manifest versions agree (0.17.0). All 32 non-xlox package site routes match their workspace package set and exist. The SDK website package mirror was regenerated with the current sync transformation from its owning README; UIkit, infra and types were already byte-identical to the expected transformation. This is a scoped static check, not the full site-sync command or build. The 443 source-reconciled records still require declaration regeneration; verifier deliberately fails closed while these flags remain. Local Git DNS is unavailable and no workspace commands were executed.

## Iteration 4 — exact declaration content reconciliation

All 443 previously flagged non-package dossiers were regenerated as source-declaration snapshots (1,329 documents) from current branch sources at cd47b5bd28615021e9ad36a823842ae289bccc11. Each stable ID and original manifest acceptance string was retained exactly. 40 utility type declarations and 3 hook types now reference authoritative @saplings/types source and the verified UIkit re-export; 400 other records are reconciled in their respective SDK/UIkit locations, including the SSE method and pinned Zod compatibility exports. Snapshot excerpts are intentionally bounded and link to pinned full source; they are not full AST signatures or runtime certification. Original generated files remain accessible at the pinned pre-regeneration commit. The generator now scans shared types under the historical IDs and shares a deterministic renderer with the scoped snapshot reconciler. The verifier checks exact source lines / compatibility exports in addition to source paths and technical source sections. Full canonical AST regeneration and workspace verification still require a checkout with dependencies.

### Closure checklist — post-regeneration evidence

Compared all 866 active records to the complete Git tree: 2,598/2,598 triplet files; zero missing or unindexed triplets; zero missing source paths; 443 exact declaration snapshots and zero unresolved source-reconciliation flags. All 866 stable dossier directories/IDs were retained; all 443 original acceptance strings compare equal to the previous manifest. 1,328 of 1,329 regenerated files have different blob hashes (one already matched the generated content). All 84 archival document blobs remain unchanged. The full canonical AST generator and verification command were not executed because Git DNS resolution fails in the local container and pnpm is unavailable.

All 32 public package mirrors were compared using the current site-sync rendering transformation and the owning README; CLI was refreshed, the other 31 matched (SDK was refreshed in the previous iteration). All 102 navigation routes exist. Private xlox-ui is intentionally excluded from the published site package list. Full Mintlify export/build remains unexecuted.

Archive reference check: GitHub search returned incomplete results for the root path and five representative former package IDs. A path-aware repository checkout checker, `node scripts/check-retired-dossier-links.mjs`, was implemented and its six scoped cases exercised. The ten directly inspected indexes/manifests/generator/setup/audit records had 0 active stale references. A repository-wide result is not established until the checker runs against a complete Git checkout; historical pinned references and evidence archives are intentionally allowed. Do not mark the PR merge-ready until canonical regeneration, workspace verification, website build and the full reference checker pass.

Independent post-write validation re-read all 26 authoritative source files/manifests and checked every recorded source declaration line and compatibility export: 443/443 matched. The six touched JavaScript scripts passed a syntax parse after removing ESM import/export syntax for the connector's JavaScript runtime (not Node execution). Two additional archived-link cases covered branch names with slashes and raw GitHub URLs, for eight exercised reference-check cases total.

## Iteration 5 — executable final qualification

The clean-checkout qualification script runs gates 1–6; the manually dispatched Documentation Pages workflow permits non-main branch validation and its existing build script provides gate 7 (package/example build, Mintlify broken-link validation and export, Storybook checks). Main deployment and paused automatic triggers are unchanged. The root checker distinguishes pinned historical links, active path tokens and plain mentions; raw grep output must still be reviewed for reference-style or dynamically assembled paths. The qualification rejects stable ID or acceptance loss, archive changes and uncommitted regeneration drift. No checks are marked passed just because a harness exists. Local checkout DNS is unavailable and the connector cannot dispatch workflows. Select this PR branch in the existing Documentation Pages workflow and choose Run workflow, or execute the following on a clean checkout. Do not deploy from the PR branch.

```bash
pnpm install --frozen-lockfile
bash scripts/qualify-documentation-cleanup.sh
bash scripts/build-docs-pages.sh /saplings "$(mktemp -d)/site"
```

## Iteration 6 — tracker IDs 3, 4 and 5

Evidence against [f7fae5e](https://github.com/snrakshith/saplings/commit/f7fae5eb8ab31c53f317627a3e821c1c18ed351e): the complete recursive tree contained 9,868 entries. The actual site-sync script bodies were exercised in seven batches with a Git-tree-backed in-memory filesystem and the 32 public package manifests, README files, existing mirrors and site configuration. Only filesystem/import adapters and the batch loop were substituted. All 32 regenerated MDX files were byte-for-byte unchanged, and all 32 passed the check logic; 102 unique configured routes existed, with zero missing/extra package routes. IDs 3 and 4 are content-level qualified, not native pnpm execution or Mintlify export evidence.

ID 5: executed root-reference classification on 17 named core docs/scripts/workflows at the same commit: 0 active paths, 3 immutable commit-pinned references, 6 plain mentions (historical text, test command and checker constants). Both GitHub code searches reported incomplete results and zero hits, so the full tracked-file reference audit remains open. The checker now handles Markdown reference definitions and HTML href/src as well as inline paths, and logs raw grep lines for review. Twelve root classifier cases and four dossier assertions passed in the connector JavaScript runtime. Corrected stale automatic workflow trigger/deployment prose in the website README. This file is not one of the generated package mirrors. No package or application code changed. To execute only the requested gates on a clean checkout, run:

```bash
bash scripts/qualify-documentation-cleanup.sh --website-references-only
```

The scope runs IDs 3–5 independently of canonical AST generation, rejects generated drift and reports raw reference hits. Native Node/pnpm execution, complete repository grep, and review of dynamic references remain necessary for formal closure. No merge or additional deletion.

## Iteration 7 — tracker IDs 1, 2 and 6

Fresh verification at [1cd72a2](https://github.com/snrakshith/saplings/commit/1cd72a2d0320d70f6dd7b4070c7afd9ac5da3e86): 9,868 tree entries, 866 active dossiers / 2,598 triplets, no missing or orphan triplets, missing source paths, duplicate directories or source-reconciliation flags. All 443 declaration snapshots were independently compared to 26 authoritative files and manifests, with zero mismatches. The 182 SaaS evaluation records have no missing source inputs. Compared the original 890 records to current active and archival inventories: all 862 retained IDs and their acceptance strings match exactly, 28 archived records retain their acceptance, four new package records, zero lost records. All 84 archived documents match their original Git blob hashes at the pinned baseline, with no retired paths in active inventory. Added immutable expected blob hashes to the archive manifest and a standalone integrity verifier, strengthened manifest group/identity validation, and added an AST plan mode that performs preflight and reports drift before writing. AST extraction now rejects parse errors and excludes ECMAScript private identifiers from class-member excerpts. Added an independent gates 1/2/6 execution path. Full TypeScript AST regeneration and native full verifier were not run; repository clone remains blocked by DNS and pnpm is unavailable. Full archive inbound-reference grep remains pending. Static source verification is not equivalent to canonical regeneration or full content certification.

```bash
node scripts/generate-feature-specs.mjs --plan
bash scripts/qualify-documentation-cleanup.sh --dossiers-archive-only
```

## Iteration 8 — duplicate historical dossier removal

Supersedes physical archive retention and blob-verification steps in earlier iterations. Removed 86 files (28 triplets plus README and manifest) from the current tree after comparing all 84 archived blobs with the pinned originals. Consolidated ownership, 28 exact acceptance records and original links in [package migration history](architecture/PACKAGE_MIGRATION_HISTORY.md). All replacement export subpaths verified against SDK/UIkit manifests. No application code or active feature triplets changed. Retired standalone build targets are superseded; domain-specific acceptance remains open until current owner evidence establishes closure. The history record replaces the archive manifest as input to the retired-path checker. Full repository grep and checkout qualification remain pending; code search was incomplete. No Git history rewrite or merge performed.
