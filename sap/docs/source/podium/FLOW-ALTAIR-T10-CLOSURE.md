# T10 — Qualification and release evidence

Scope: Batch 12 (PFA-12-01 through PFA-12-15), based on main. This is a dedicated review PR; the parallel engineering plan's shared-file integration policy still applies. Shared roadmap and package scripts are unchanged; the existing manual CI qualification job is extended in this PR.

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

Eight focused cases cover fixture execution across four suites, missing/denied evidence, tampering/reuse, cancellation and reauthorization. Tests are authored; full execution and live qualification are not claimed in this PR increment. No CI triggers or dependencies changed. Shared tracker reconciliation remains with the integration owner.

## Consolidated T10 implementation iteration

All twelve partial tasks have executable development work in this PR; this is not a declaration of twelve completed tasks. Reuses the existing identity, scope, secret, build, native provider, artifact, operator, SBOM and worker regression suites. The development gate executes fixed local commands, emits a commit-bound report, and returns nonzero for failed or missing checks. The existing opt-in CI qualification job invokes it, validates the generated SBOM, and uploads development evidence; automatic triggers are unchanged.

| Task | Implemented increment | Closure still required |
|---|---|---|
| PFA-12-02 | Browser identity regression and existing qualification harness | Full local issuer negative cases and approved isolated issuer evidence |
| PFA-12-03 | Scoped API authorization and persistence suites in executable gate | Execute integrated browser/API/PostgreSQL adversarial cases |
| PFA-12-04 | Secret and provider diagnostic suites in gate | Complete end-to-end canary flow across responses, storage and telemetry |
| PFA-12-05 | Build sandbox contract regression in gate | Actual isolated Linux sandbox execution and reviewed containment evidence |
| PFA-12-06 | Existing CycloneDX installed production npm graph generation plus SHA-256, commit, dependency-reference and reachability verification in CI | Run frozen dependency install and actual SBOM generation; image/OS inventory and supply-chain policy review remain open |
| PFA-12-07 | Existing artifact attestation regression and signed release evidence verifier | Trusted builder signing and independent artifact provenance integration |
| PFA-12-08 | Provider boundary regression | Actual reviewed IAM policy and isolated permission qualification |
| PFA-12-09 | Engine adapter contract regression | Version-pinned native compatibility matrix and executions |
| PFA-12-10 | Existing manual CI job runs new development gate and SBOM validator, uploads report | Run job successfully; required release gate/branch enforcement requires integration-owner decision |
| PFA-12-11 | Disposable SQLite runtime journal encrypted snapshot/restore and integrity/isolation/cleanup drill | Execute drill in workspace, then native engine backup/restore with measured RTO/RPO |
| PFA-12-12 | Bounded canonical journal and worker load drill using explicit provider fixture | Execute workspace drill and native workload, recovery/isolation qualification |
| PFA-12-15 | Twelve-task commit/scope/release-bound signed observations, verified evidence bytes, independent reviewer signature and local fail-closed CLI | Actual trusted collector evidence and independent release review |

Development status remains 3 Implemented / 12 Partial / 0 Planned (20%); the new increments are substantial but not yet sufficient to close the outstanding functionality under the roadmap definition. The SBOM validator and manual CI gate are implemented for their narrow scopes; the broader task acceptance gates are still open. Fixture results never certify a live provider or replace independent review.

### Execute the complete development gate

From a full checkout, with the existing pinned workspace tools installed:
```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:console
pnpm exec playwright install --with-deps chromium
node platforms/podium/tools/acceptance/flow-altair/development-gate.mjs --confirm-local-fixtures
pnpm run sbom:podium-delivery
node platforms/podium/tools/acceptance/flow-altair/sbom-gate.mjs
```
The existing manual CI job also executes the disposable PostgreSQL contracts. Use only test/staging infrastructure and approved isolated targets. To evaluate the protected local release bundle:
```sh
node platforms/podium/tools/acceptance/flow-altair/verify-release.mjs --confirm-reviewed-local-inputs /protected/policy.json /protected/bundle.json /protected/evidence
```
The policy contains the exact commit, campaign, project, tenant, environment and release digest, per-task collector public keys and an independent reviewer public key. Observations must be signed over the canonical payload, fresh, pass, and reference unique content-addressed evidence bytes. Review signs the ordered observation payload hashes. No command deploys or authorizes a release; verified evidence still requires release approval.

### Verification recorded in this iteration

Node 22.16.0 isolated SBOM regression: 2/2 passed. The local copies matched Git blob hashes for existing `scripts/podium-delivery-sbom.mjs` (658bbe75d4c7dd5a148c8f781f61f46aaa352c2c), new `sbom-gate.mjs` (a4d4a73f1ad93ee2c023f0973c10e08ceafa354c) and `sbom-gate.suite.mjs` (49508524bb73dab1b791d7d39382bad54c87653e). This tests synthetic dependency graph generation and rejection of incorrect hashes/commits and malformed graphs; not a real installed dependency inventory. The full checkout is unavailable due to GitHub DNS resolution and pnpm is absent; the remaining new suites, full build and CI job are unexecuted here. No live provider resources changed and no independent signoff claimed.
