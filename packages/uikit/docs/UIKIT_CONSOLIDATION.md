# Single publishable UI kit

One manifest, one source tree and one build. The eleven former nested module projects have been removed; their source code is now in `src/`, and their complete original documentation, licenses and historical configuration are in `docs/modules/`. Earlier source snapshots remain under `docs/consolidation/`.

| Area | Consolidation |
| --- | --- |
| Hooks | Standard state, async, browser and storage implementations live in src/hooks. Tuple and callable adapters retain their contracts. |
| State | One store engine powers partial merges and replacement semantics; persistence, selector, document and channel APIs are exported directly. |
| Utilities | One canonical utility implementation per family; old server path forwards to the same server module. |
| Validation | Foundation v, independent native schemas and Zod CJS/ESM compatibility live in src/validation. The 138 former validation export mappings are retained under /validations; foundation remains /validation. |
| Forms | Accept both foundation issues and Zod-compatible error.issues without losing field mappings. |
| Other modules | Client, forms, React bindings, i18n, remote config and support are direct source modules. SDK-owned storage is an optional peer integration, not another UI kit workspace. |

## Import mapping

- Former hooks root: `@saplings/uikit/hooks/standard` (object-shaped hooks); toolkit hooks remain `@saplings/uikit/hooks`.
- Former state root: `@saplings/uikit/state/standard` (replacement semantics); toolkit partial merge stays `@saplings/uikit/state`.
- Former validations root and all its subpaths: `@saplings/uikit/validations[/subpath]`.
- Other former module roots and subpaths: `@saplings/uikit/<module>[/subpath]`.
- SDK remains the canonical tenant storage implementation. Install a compatible SDK when consuming /storage.

The build copies checked-in compatibility assets to dist; no nested module is published. Runtime, typecheck, pack and downstream migration must be verified before merge.
