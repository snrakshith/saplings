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

The old root template symlink and explicitly marked re-export modules are temporary internal migration aids. Do not create additional aliases. A duplicate implementation is different from a re-export; inspect and preserve the actual canonical code before removing any wrapper.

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

The strict audit is a structural check, not proof of behavioral equivalence. The strict check now rejects any tracked entry in the old operational, storage, governance, test and fixture directories, including non-code redirect files. It also discovers side-effect test wrappers and extensionless frontend imports. Full checkout audit and wrapper deletion remain pending; the connector session cannot execute Git commands against the repository. Preserve the intentionally paused CI triggers; manual validation is required before merge.

## Local qualification entry point

Run `pnpm run qualify:podium-layout` from a clean checkout with browser prerequisites installed. It stops on the first failed command and includes the strict path audit, frozen install, builds, formatting, lint and the documented regression commands. It does not modify CI triggers or substitute for a successful run. The strict gate is expected to fail while the legacy entries remain. The existing CI workflow also exposes the optional `podium_layout` manual input on the selected branch. This runs the same qualification command and uploads the read-only audit report even when qualification fails. No automatic triggers have been enabled. A successful run has not been observed.

## Engineering closure tracker — PR #129

| Batch | Implementation status | Verification / remaining work |
| --- | --- | --- |
| 6 | Partial | Canonical test tree migration, selected repository regression callers and audit rules updated. Thirteen additional regression suites now import canonical modules directly. Full repository content audit remains outstanding. |
| 7 | Partial | Old test and fixture directories removed. Standalone storage-broker wrappers deleted and canonical executable guard simplified; root templates symlink and other compatibility re-exports remain. Repository-wide caller and runtime verification pending. |
| 8 | Implemented | All 123 original test/fixture files relocated under tests/; nested crash fixture preserved. Package scripts, Vitest discovery, browser acceptance and Starter PostgreSQL contract imports updated. Full suite execution pending. |
| 9 | Partial | Shared scaffold loading and selected canonical imports implemented. Additional settings, governance, frontend, infrastructure and adapter regression callers migrated; remaining re-exports require full caller reconciliation. |
| 10 | Verification pending | Frozen-lockfile installation, TypeScript builds, lint/format, browser, engineering and fixture regressions remain unexecuted in this connector session. |

The checkout could not be retrieved from the local execution environment (GitHub DNS resolution failed). GitHub tree-level inventory checks are not a substitute for executing the application and regression suites. Do not merge based on relocation counts alone.
