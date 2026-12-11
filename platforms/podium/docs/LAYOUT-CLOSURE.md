# Canonical Podium layout closure

Podium is a greenfield application without live downstream consumers. Keep one implementation per capability; internal callers must use the owning module. Do not preserve legacy entry points solely for external compatibility.

## Target

- `src/server/` and `src/web/`: capability-oriented implementation and composition roots.
- `templates/`: single physical application template library.
- `shared/templates/`: governance contracts, not copies of scaffold source.
- `runtime/storage/`: standalone broker.
- `tools/`: operational tooling.
- `tests/` (future move): regression and fixture suites with existing discovery and invocation semantics preserved.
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

The strict audit is a structural check, not proof of behavioral equivalence. Full checkout audit and wrapper deletion remain pending; the connector session cannot execute Git commands against the repository. Preserve the intentionally paused CI triggers; manual validation is required before merge.
