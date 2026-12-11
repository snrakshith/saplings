# Canonical Podium layout closure

Podium is a greenfield application without live downstream consumers. Keep one implementation per capability; internal callers must use the owning module. Do not preserve legacy entry points solely for external compatibility.

## Target

- `src/server/` and `src/web/`: capability-oriented implementation and composition roots.
- `templates/`: single physical application template library.
- `shared/templates/`: governance contracts, not copies of scaffold source.
- `runtime/storage/`: standalone broker.
- `tools/`: operational tooling.
- `tests/`: regression and fixture suites with existing discovery and invocation semantics preserved.
- `docs/`: current architecture, runbooks and retained historical acceptance material.

The root template symlink and the old operational, storage and template-governance directories have been removed. All 155 additional hash-verified server and web re-exports have been removed; their former paths are retained only in the audit mapping. Do not create additional aliases. A duplicate implementation is different from a re-export; inspect and preserve the actual canonical code before removing any wrapper.

## Reconciliation

Run from a clean checkout of this PR:

```sh
pnpm run audit:podium-layout > /tmp/podium-layout-before.json
pnpm run audit:podium-layout --rewrite > /tmp/podium-layout-rewrite.json
git diff
pnpm run audit:podium-layout > /tmp/podium-layout-after.json
```

The audit scans Git-tracked UTF-8 files, reports skipped binaries and symlinks, recognizes exact single-statement compatibility re-exports and identifies source and emitted-server import targets. The rewrite mode changes only recognized module imports, import-meta-relative URLs and root-scoped filesystem reads. Review all changes. It does not delete files or claim to identify dynamically constructed paths. The report's review entries can include intentional generated archive keys, route strings and historical references; distinguish those from real checkout dependencies. Also inspect shell, YAML, Markdown, glob patterns, side-effect test wrappers and legacy console paths.

After migrating remaining physical callers, remove the old root alias and compatibility files, update the layout guard to require their absence, replace the old source-structure test with canonical-path assertions, and run the strict audit:

```sh
pnpm run audit:podium-layout --check
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:console
pnpm run build:starter
pnpm run test:console:fixtures
pnpm --filter @saplings/console run test:engineering:node
pnpm --filter @saplings/console run test:storage-broker
pnpm run verify:starter
pnpm test
```

The strict audit is a structural check, not proof of behavioral equivalence. The strict check now rejects any tracked entry in the old operational, storage, governance, test and fixture directories, including non-code redirect files. It also discovers side-effect test wrappers and extensionless frontend imports. The four P0 path deletions have been committed; audit-only retired path mappings preserve detection after deletion. The remaining 155 hash-verified source wrappers have also been deleted. Full checkout caller audit is pending; the connector session cannot execute Git commands against the repository. Preserve the intentionally paused CI triggers; manual validation is required before merge.

## Local qualification entry point

Run `pnpm run qualify:podium-layout` from a clean checkout with browser prerequisites installed. It stops on the first failed command and includes the strict path audit, frozen install, builds, formatting, lint and the documented regression commands. It does not modify CI triggers or substitute for a successful run. The strict gate rejects reintroduced retired wrappers and stale physical callers. The existing CI workflow also exposes the optional `podium_layout` manual input on the selected branch. This runs the same qualification command and uploads the read-only audit report even when qualification fails. No automatic triggers have been enabled. A successful run has not been observed.

## Eight development priorities

| Priority | Activity | Implementation | Verification |
| --- | --- | --- | --- |
| P0 | Remove root templates symlink | Removed | Full caller audit pending |
| P0 | Remove ops compatibility wrappers | Removed (10 files) | Full caller audit pending |
| P0 | Remove storage-broker compatibility wrappers | Removed (3 files) | Full caller audit pending |
| P0 | Remove template-governance compatibility wrappers | Removed (8 files) | Full caller audit pending |
| P1 | Remove redundant server re-exports | Removed (46 total, 43 in this iteration) | Full caller audit pending |
| P1 | Remove redundant frontend re-exports | Removed (114 total, 112 in this iteration) | Full caller audit pending |
| P1 | Repository-wide physical path verification | Partial | Full checkout unavailable |
| P1 | Build, formatting and regression qualification | Command implemented | Not executed |

## Engineering closure tracker — PR #129

| Batch | Implementation status | Verification / remaining work |
| --- | --- | --- |
| 6 | Partial | Canonical test tree migration, selected repository regression callers and audit rules updated. Thirteen additional regression suites plus three template-governance suites and physical template callers have been migrated. In the source-alias deletion iteration, 142 selected file inspections (including overlap) found and migrated 32 source/route/regression files. Full repository content audit remains outstanding. |
| 7 | Implemented (verification pending) | Old test and fixture directories removed. Root templates symlink, all 21 legacy ops/storage-broker/template-governance files, and six redundant executable alias guards removed. All 160 identified redundant source re-exports removed across both iterations. Repository-wide caller qualification is pending. |
| 8 | Implemented | All 123 original test/fixture files relocated under tests/; nested crash fixture preserved. Package scripts, Vitest discovery, browser acceptance and Starter PostgreSQL contract imports updated. Full suite execution pending. |
| 9 | Implemented (verification pending) | Shared scaffold loading and selected canonical imports implemented. All 160 identified redundant source re-exports removed across both iterations; canonical route, regression, middleware and PostgreSQL contract callers migrated. Full caller reconciliation and runtime verification pending. |
| 10 | Verification pending | Frozen-lockfile installation, TypeScript builds, lint/format, browser, engineering and fixture regressions remain unexecuted in this connector session. |

The final recursive Git tree confirms the 155 additional mapped aliases are absent and every mapped canonical target exists. This is physical-layout evidence only; no claim of a clean exhaustive reference scan or passing tests is made.

The checkout could not be retrieved from the local execution environment (GitHub DNS resolution failed). GitHub tree-level inventory checks are not a substitute for executing the application and regression suites. Do not merge based on relocation counts alone.
