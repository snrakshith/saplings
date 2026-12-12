# T05 — Mobile and OTA engineering closure

Track-only review branch from main `8a1644c51b62fd9be978c3eaf95dec9686ba9949`. This is an independent draft PR, per the requested split; the shared roadmap, package scripts, worker router and all other track-owned files remain unchanged. Consolidation requires integration-owner review.

## Baseline and remaining gates

15 tasks: 3 Implemented, 12 Partial, 0 Planned. No status advancement in this initial slice.

| Task | Development status | Remaining closure |
|---|---|---|
| PFA-07-01 | Partial | Isolated Android Linux runner, pinned checkout and build receipt |
| PFA-07-02 | Partial | Scoped signing reference, authorized signer and signature verification |
| PFA-07-03 | Implemented | Retain Android artifact discovery regression |
| PFA-07-04 | Partial | Play sandbox adapter, fenced durable dispatch and receipt |
| PFA-07-05 | Partial | Isolated macOS runner, pinned checkout and build receipt |
| PFA-07-06 | Partial | Scoped iOS signing and independent signature verification |
| PFA-07-07 | Implemented | Retain iOS artifact discovery regression |
| PFA-07-08 | Partial | App Store Connect sandbox adapter and durable dispatch receipt |
| PFA-07-09 | Partial | Expo protocol HTTP response and durable selection |
| PFA-07-10 | Partial | Immutable scoped asset origin and verified read-back |
| PFA-07-11 | Implemented | Retain signed manifest and hash regressions |
| PFA-07-12 | Partial | Persist channel selection, fenced rollback and independent verification |
| PFA-07-13 | Partial | Initial read-only reconciler added; native adapters and durable receipt wiring outstanding |
| PFA-07-14 | Partial | Independent approval, staged rollout and persisted selection |
| PFA-07-15 | Partial | Isolated device/store sandbox acceptance evidence |

## First slice — PFA-07-13

`src/server/flow/mobile-store-reconciliation.ts` provides an opt-in observation function compatible with the existing native mobile host observation signature. It reuses the canonical RuntimeScope and RuntimeOperation types, compares trusted durable dispatch evidence with fresh provider observations, fails closed for mismatches, non-published states, cancellation and authorization changes, and never uploads. Store adapters must independently obtain provider state using the correct scoped store account. The receipt repository must guarantee artifact-to-release binding and durable scope. A provider read must not simply echo the dispatch request.

Regression fixture: `tests/t05-mobile-store-reconciliation.test.mjs`.

From the Podium directory, Node 22+:

```sh
node --experimental-strip-types --test tests/t05-mobile-store-reconciliation.test.mjs
```

The tests are authored, not yet verified against a full workspace checkout. No store credentials, actual store publication, device tests, or production qualification are included.

## Integration sequence

1. Runner/signing ports and scoped evidence; reuse existing mobile driver, artifact discovery and secret bindings.
2. Store sandbox adapters and durable dispatch receipts; compose the new reconciler into NativeMobileHost.observe.
3. OTA manifest/asset origin, selection persistence, rollback and rollout using existing OTA driver and rollback port.
4. Integration owner applies shared repository/router and test-suite registration changes; T09 handles shared UI wiring.
5. Run full build/typecheck, focused regression, native sandbox/device qualification and update canonical roadmap only with accepted evidence.
