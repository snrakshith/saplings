# Unified React Toolkit

One package (`@your-org/react-toolkit`), one build, one test command. Existing React public paths remain stable. The two former root projects are relocated into this package, not maintained as independent packages.

| Entry point (after package name) | Implementation | Runtime |
| --- | --- | --- |
| `/hooks`, `/state`, `/query` | Original React modules | React 18+ |
| `/validation` | All six original schema files | Browser/Node |
| `/utils` and `/utils/es-toolkit` | Shared primitives, collections, strings, objects, math, async | Browser/Node |
| `/utils/date` | Dates and intervals | Browser/Node |
| `/utils/fp` | Functional programming | Browser/Node |
| `/utils/hooks` | Framework-neutral observables and lifecycle primitives | Browser/Node; browser APIs where needed |
| `/utils/i18n` | Localization and formatting | Browser/Node |
| `/utils/iterators` | Sync and async iterables | Browser/Node |
| `/utils/permissions` | RBAC/ABAC evaluator | Browser/Node; enforce on server |
| `/utils/storage` | Browser storage/cookies and memory store | Browser or memory-only Node |
| `/utils/types` | Type-level utilities, Result/Option | Browser/Node |
| `/server` | Crypto, files, streams, HTTP, compression | Node only |

The root export retains `hooks`, `state`, `query` and adds `utils`, `validation`. Import individual subpaths to avoid loading React on backend applications. Server code uses a Node export condition and is never imported by browser/shared barrels. Names that overlap remain separate rather than silently overriding implementations.

## Migration
- `@foundation/validation` → `@your-org/react-toolkit/validation` (same schema API).
- Former ES utility source files → `/utils/<original-file-without-extension>` except `server.ts` → `/server`.
- Original React imports stay the same. The npm scope is unchanged; this is not a registry publication.

## Preserved files
- Foundation source → `src/validation/`; test → `tests/validation/`; example → `examples/validation/`.
- Foundation README, changelog, roadmap and original license → `docs/validation/`. The old package manifest, tsconfig and gitignore are retained there as historical configuration, not an active nested package. Its strict compiler flags are enforced by `tsconfig.validation.json`.
- ES utility README → `docs/utilities/README.md`; nine utility files → `src/utils/`, and Node helper → `src/server/server.ts`.
- Original React source, tests, examples, docs, license and configurations remain, with additive public exports and documentation.

## Verify
From the package root: `npm install`, then `npm run verify`. Existing tests are retained; utility smoke tests and built-package export checks cover each added entry point. This is a consolidation of MVPs, not a claim that all existing behavior has been exhaustively tested or security-reviewed. Review the original roadmaps; avoid untrusted property paths in existing object helpers, and never treat client authorization as enforcement.
