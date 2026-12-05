# Batch 12 acceptance and coordinator handoff

Base: 0e3116de49e5c595f175a9baa5d6067e4a709755 (PR #61 head when Batch 12 began). Scope: only the 15 Batch 12 assignments. Existing application lifecycle, authorization, release store, canonical reviewed plans and Console catalog are reused. No CI/workflow, dependency, lockfile or canonical tracker changes. Integration is wired in this isolated branch; review shared entry points when cherry-picking.

## Task evidence

| ID | Evidence | Disposition |
|---|---|---|
| IDP-01-033 | Commands and README paths come from the exact immutable reviewed plan; independent test passed | Domain verified |
| IDP-01-034 | Scoped authenticated mock connection evidence, rejects mismatches; durable reopen test passed | Domain verified; mock only |
| IDP-01-035 | Stale/future/wrong-scope health is unknown; persistence and expiry tested | Domain verified |
| IDP-01-038 | Link round-trip and malformed/duplicate scope rejection passed | Browser navigation pending |
| IDP-01-039 | Direct package manifest dependencies with manifest paths; test passed | Domain verified |
| IDP-01-040 | SQLite stage-attempt duration/outcome metadata; no secrets in metric fields; persistence tested | Domain verified |
| IDP-01-041 | Native form controls, keyboard submission, heading focus; Playwright scenario added | Browser pending |
| IDP-01-042 | Empty, loading, error, reload/retry states; fault-injection browser scenario added | Browser pending |
| IDP-01-044 | Independent SQLite connections and independent child processes racing; one application and operation | Verified locally |
| IDP-01-045 | Forced child-process exit after durable provider write; expired lease recovery without second side effect | Verified locally |
| IDP-01-046 | Failed-stage resume across new connection with stable key; previous success not repeated | Verified locally |
| IDP-01-047 | Full wizard via mock driver through connection, scoped links and handoff; Playwright scenario added | Browser pending |
| IDP-01-048 | Viewer, foreign project and environment access denied at lifecycle boundary | Domain verified; integrated HTTP/browser pending |
| IDP-01-049 | Clean-checkout quickstart and explicit mock-provider opt-in | Clean-checkout walkthrough pending |
| IDP-02-008 | Existing release transaction reused; forced source and event write failures roll back all three records | Verified locally |

## Execution evidence

Node.js v22.16.0: 14 passed, 0 failed. Six domain/deep-link tests, five SQLite lifecycle tests, one real SQLite release transaction test, two independent-process tests. Tests ran from local copies of the repository source; source Git blob hashes matched the staged tree. The local harness used Node's experimental TypeScript transform and two trivial .js re-export shims to resolve the repository's compiled import specifiers. The 12 Vitest cases were executed using equivalent node:test wrappers (imports adjusted for the isolated harness); the standalone recovery script ran unmodified using its documented test-only module URL override. Domain/deep-link TypeScript strict check also passed with TypeScript 5.8.3 and ES2022/DOM libs.

Verified source blobs:
- application-lifecycle.ts: 1f54e2a1fba7ff13faeadc989e49221af33e761a
- application-journey.ts: 59f576648d4f7ddc6cfed5bb2f7ddcefa06f62f6
- application-golden-path-mock.ts: 5b95f66a3b52502ef7075cd8775b8035b059b793
- golden-path-links.ts: 03a4d348bb678fff53accfc22fb7925202907baa
- software-releases.ts: 6442a8361cdbb76ac8e636149bb7d785d7afa050
- input.ts: 2ad20b7f71d3ae59e21659f9660bee73348fc22e
- golden-path-recovery.mjs: 3d3372d335362107e8b7a35ba24ce4710a354b66

The full GitHub checkout could not be fetched in the local runner because GitHub DNS resolution failed; therefore the repository-wide Console build, integrated HTTP/browser suite and clean-checkout walkthrough were not executed. A mock health result is not live provider evidence. The mock provider keeps its simulation receipts in memory and is not suitable for real external side effects; the separate crash test uses a durable SQLite provider receipt. A scoped connection that completes without an observation remains health-unknown; no live health polling is included. The duration metric is emitted for completed/returned attempts, not the duration of an abruptly terminated process. No canonical closure is claimed.

Coordinator: inspect the branch diff and reconcile shared changes before cherry-pick or merge into PR #61. Run the targeted Vitest, build and browser commands in QUICKSTART.md, then update canonical tracker only with accepted evidence.

## Follow-up verification

The 14 independent local Node/SQLite tests were re-executed successfully (14 passed, 0 failed). Follow-up UI changes preserve a failed application selection for retry, show an in-flight status and defer link-heading focus to the next frame. Client-side future-dated observations are unknown. The integrated browser suite and clean-checkout walkthrough remain pending because the local workspace checkout/dependencies are unavailable. No additional closure claimed.
