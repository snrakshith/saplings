# Batch 15 — first increment acceptance
Base: d766629b6a2d4105221ae9a2f1a62898cda107ec (PR #61 head when work began). No CI, dependency manifests, lockfile or canonical tracker changes. Isolated branch for coordinator integration.

| ID | Evidence and status |
|---|---|
| IDP-02-048 | Component registration SOP added; review/walkthrough pending. |
| IDP-03-008 | Four-field projection and invalid state/revision rejection locally verified. |
| IDP-03-009 | Existing managed mock lifecycle reused; live transition fencing tested; mock audit/restart test added, not executed. |
| IDP-03-011 | Existing scoped fixture UI enhanced with explicit unknown state and refresh-before-retry; browser pending. |
| IDP-03-012 | Host-side authenticated transport and bounded typed projection tested with deterministic transport; actual remote service endpoint and live verification pending. |
| IDP-03-013 | Existing SQLiteStore wired into opt-in fixture; restart test added, SDK workspace execution pending. |
| IDP-03-017 | Host binding registry, exact target, origin and credential validation locally verified. |
| IDP-03-018 | Scope mismatch, invalid state and oversized response rejection locally verified. |
| IDP-03-019 | Timeout abort and unknown status locally verified. |
| IDP-03-020 | Status-first provisioning and post-commit timeout reconciliation tested; remote authoritative reads and atomic uniqueness required. |
| IDP-03-029 | Bounded runtime tenant directory separates draft status and runtime state; browser pending. |
| IDP-03-034 | Pending: canonical Kingsman runtime realm status service. |
| IDP-03-035 | Pending: canonical Kingsman client lifecycle mutations and audit. |
| IDP-03-036 | Pending: runtime redirect URI validation form using canonical validator. |
| IDP-03-037 | Pending: canonical Kingsman membership administration. |

## Local execution
Node v22.16.0: six tests passed, zero failed against exact copies of runtime-tenant-bound.ts (941b51021b3d61a0cee6946448eabe1f81965048) and runtime-tenant-host.ts (99a5b570d00654cfde8f5b36cc2837ca3560b871); both blob hashes checked against staged GitHub tree. Equivalent node:test wrapper, adjusted imports, and minimal ESM shims for the existing InputError and environment validator were used. The real SDK fixture restart suite, full checkout build and browser acceptance were not executed; GitHub DNS and workspace dependency availability block them in this runner.

This is not a live runtime service deployment. Live providers must implement the documented authenticated host contract, atomic uniqueness, revision CAS and authoritative reconciliation; managed lifecycle options are intentionally unavailable for the live transport. In-process mutation fencing is not distributed locking. No canonical task closure is claimed.
