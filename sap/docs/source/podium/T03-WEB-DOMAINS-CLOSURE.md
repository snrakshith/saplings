# T03 — Static websites and domains: independent delivery tracker

Base: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (main). Scope: PFA-04-01…15 and PFA-05-01…15. Baseline: 22 Implemented, 8 Partial, 0 Planned (73.3%). Target: 30/30 development Implemented. This dedicated PR is an independent review lane requested after the parallel plan; shared roadmap and integration files remain under integration-owner control.

| Task | Status | Remaining acceptance |
|---|---|---|
| PFA-04-06 | Partial | Qualify existing rootless pinned-image runner on an approved Linux host; prove network, filesystem, cancellation, resource and secret isolation. |
| PFA-04-11 | Partial | Revalidate dedicated CloudFront binding, certificate and deployed HTTPS policy at DNS dispatch; exercise distribution changes and receipt replay, then verify real routing. |
| PFA-04-12 | Partial | Preserve lease-fenced diagnostics; agree safe log retention/streaming contract and prove bounded redacted output with browser coverage. Do not retain raw secrets. |
| PFA-04-15 | Partial | Exercise pinned source, isolated runner, manifest, immutable storage, release selection and public HTTPS verification in a single end-to-end scenario. |
| PFA-05-02 | Partial | Preserve close/reopen fencing; implement scoped, retention-aware artifact reclamation with durable recovery and no cross-scope deletion. |
| PFA-05-07 | Partial | Fail closed at alias dispatch when distribution, certificate or HTTPS policy changes; qualify redirect and TLS behavior on approved targets. |
| PFA-05-09 | Partial | Integrate reference-only backend mounts through the existing container host; verify scope, workload identity and absence from static bundles and logs. Coordinate T04 shared wiring. |
| PFA-05-15 | Partial | Add independent preview lifecycle and TLS qualification including stale selections, cross-scope denial and real redirect/certificate observations. |

## Initial implementation
- `aws-website.ts`: re-read binding, distribution, certificate and dedicated origin configuration in the DNS dispatch callback, reject drift/cancellation before Route 53 mutation, and validate dedicated configuration before initial dispatch. This narrows the check-to-dispatch race; AWS does not provide an atomic cross-service condition, so post-dispatch observation remains necessary.
- `delivery-closure.test.mjs`: extend the existing fake AWS provider regression with policy, deployment and certificate drift between initial observation and dispatch; confirm zero writes and successful normal replay.
- Existing SDK storage adapter, AWS journal, website worker/store, health probe, secret reference contract and shared types are the reuse points. No new package, dependency, live AWS action or CI change.
- Full build and test execution are not yet verified. Do not advance roadmap rows on authored tests alone.

## Verification
From a dependency-installed checkout: `pnpm --filter @saplings/console build`, then `pnpm --filter @saplings/console test:website-delivery`, `pnpm --filter @saplings/console test:website-mock`, and `pnpm --filter @saplings/console test:delivery-qualification`. Approved isolated host and AWS qualification require separately configured targets. Record commit and actual evidence before closure.

## Increment 2 — runner, lifecycle and backend references
- PFA-04-06: explicitly suppress proxy inheritance and image-declared volumes; reject already cancelled work before host invocation. Existing rootless, offline and bounded archive profile retained. Real Linux host qualification pending.
- PFA-04-12: retain fixed code-only diagnostics, reject stale lease before upload and check cancellation after each storage receipt/readback. Raw output/streaming and browser acceptance remain open.
- PFA-04-15 / PFA-05-15: extend existing canonical mock lifecycle with preview health and retirement during storage read; origin rechecks selected release before responding, health rechecks status, digest and prefix after authorization. Fixture HTTP is not live TLS.
- PFA-05-02: stale in-flight preview responses are denied after retirement; durable retention-aware physical reclamation is still pending.
- PFA-05-09: reviewed scope/workload/reference-only backend mount host with independent identity verification and negative tests. EKS/ECS composition and live identity verification remain open.
- PFA-04-11 / PFA-05-07: prior DNS dispatch hardening remains in this PR; actual CDN/DNS/TLS qualification pending.
- No roadmap rows advanced. The full workspace cannot be cloned in the current environment (GitHub DNS failure, pnpm unavailable). New tests authored, not executed. No live provider calls.

## Increment 3 — retirement recovery and HTTPS evidence
- PFA-05-02: opt-in SQLite cleanup host with durable cursor and conservative retention clock, terminal-preview-only eligibility, exact manifest keys, scoped SDK logical deletion and read-back, bounded 50-file passes and restart/replay coverage. Not registered for automatic dispatch; PostgreSQL parity, provider version expiry and real host composition still open.
- PFA-05-07 / PFA-05-15: opt-in pinned HTTP-to-HTTPS redirect proof for the reviewed dedicated host, no redirect following, same host/path only. Existing TLS asset verification remains; fixture tests now cover positive and negative redirect evidence. Real provider qualification still pending.
- Mock lifecycle now exercises retained/unauthorized/cross-scope/restarted/replayed preview cleanup without affecting selected production-style releases. No live resource deletion was performed.
- All eight remain Partial under the canonical definition of done. No workspace test result is claimed.

## Isolated execution evidence
Node 22.16.0, experimental type stripping and in-memory node:sqlite: **4/4 passed** using an exact Git blob copy of `website-preview-cleanup.ts` (887a9aff10b6c9477a62ba5982590c8c4b7b1b67), with reduced fixture schema, manifest/namespace helper stubs and in-memory storage. Cases: retention/restart/idempotent replay; cross-scope and non-retired rejection; bounded 50-file progress across restart; recovery after delete response lost. These do not establish PostgreSQL parity, workspace typecheck, real provider deletion, native sandbox or TLS qualification. The full mock lifecycle cases added to the repository remain unexecuted. Concurrent collectors must use host coordination; logical deletion must be idempotent and the terminal retirement invariant must hold. No status promotion.
