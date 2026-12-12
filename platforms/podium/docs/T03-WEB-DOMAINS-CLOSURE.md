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
