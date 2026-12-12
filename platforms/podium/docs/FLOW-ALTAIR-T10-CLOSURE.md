# T10 — Qualification and release evidence

Scope: Batch 12 (PFA-12-01 through PFA-12-15), based on main. This is a dedicated review PR; the parallel engineering plan's shared-file integration policy still applies. No edits to the shared roadmap or package scripts in this increment.

## Development closure tracker

| ID | Task | Baseline | Remaining development / evidence |
|---|---|---|---|
| PFA-12-01 | Threat model | Implemented | Maintain review as architecture evolves |
| PFA-12-02 | OIDC production qualification | Partial | Wire local issuer and approved isolated identity cases; collect signed results |
| PFA-12-03 | Cross-tenant adversarial tests | Partial | Execute scoped API, persistence and browser isolation regression |
| PFA-12-04 | Secrets redaction | Partial | End-to-end canary checks of response, artifact and telemetry paths |
| PFA-12-05 | Build sandbox qualification | Partial | Execute approved local disposable sandbox cases with no external targets |
| PFA-12-06 | Supply chain SBOM | Partial | Generate and verify complete build dependency inventory and policy evidence |
| PFA-12-07 | Artifact attestations | Partial | Connect trusted builder signing and independent artifact verification |
| PFA-12-08 | Provider IAM least privilege | Partial | Collect reviewed policy and approved isolated provider permission evidence |
| PFA-12-09 | Operator compatibility matrix | Partial | Pin engine/operator versions and execute native compatibility cases |
| PFA-12-10 | CI regression gates | Partial | Integrate required qualification into reviewed CI gate |
| PFA-12-11 | Backup/restore qualification | Partial | Execute disposable restore, verify integrity, measured RTO/RPO and cleanup |
| PFA-12-12 | Performance and capacity | Partial | Wire canonical journal and worker load, recovery and isolation probes |
| PFA-12-13 | SLO and alert runbooks | Implemented | Maintain and qualify alert delivery separately |
| PFA-12-14 | Production rollout checklist | Implemented | Apply checklist to actual releases |
| PFA-12-15 | Release evidence and signoff | Partial | Bind independently signed evidence and reviewer decision to release |

Baseline: 3 implemented / 12 partial / 0 planned (20%). No task promoted in this increment. Target: 15/15 development closure with independent production qualification tracked separately.

## First increment: executable evidence collection

`tools/acceptance/flow-altair/qualification-runner.mjs` orchestrates the existing four qualification case catalogs (OIDC, sandbox, backup, capacity). A trusted host supplies explicit handlers, an authorization callback, an isolated test/staging target and a protected evidence directory. Each case is invoked serially with cancellation, checked again for authorization, and its reported SHA-256 verified against actual content-addressed bytes using the existing production-evidence verifier. Missing/invalid/repeated artifacts do not count. Only fixed failure codes and scoped metadata are returned.

The harness has no built-in native collectors, no default target, no production dispatch, no automatic retries and no release approval capability. Cancellation is cooperative. Artifact integrity does not establish truth or origin; independent signatures, protected storage and reviewer verification are still needed. A fixture report cannot qualify live. Even an isolated-live report with every case passing remains only a candidate for review.

## Verification

From a complete checkout with dependencies:
```sh
pnpm --filter @saplings/console build
node --test platforms/podium/tools/acceptance/flow-altair/qualification-runner.suite.mjs
pnpm --filter @saplings/console test:delivery-qualification
```

Eight focused cases cover fixture execution across four suites, missing/denied evidence, tampering/reuse, cancellation and reauthorization. Tests are authored; full execution and live qualification are not claimed in this PR increment. No CI triggers or dependencies changed. Any subsequent CI wiring or shared tracker reconciliation should be coordinated with the integration owner.
