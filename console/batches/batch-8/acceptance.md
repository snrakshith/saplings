# Batch 8 — acceptance evidence

Base: cbb0c7529a7b742ae163f05f61adb945a3750051. No canonical tracker changes.

## Executed
15/15 independent cases passed in an isolated JavaScript runtime. The new module's executable statements and pinned SDK workload/lifecycle/mock source were run with TypeScript annotations removed. The committed Vitest file contains the same test bodies. Node/Vitest, workspace typecheck, HTTP, SQLite integration and live providers were NOT run: direct repository cloning and dependency resolution are unavailable in this environment. These are behavioral results, not production acceptance.

- PASS — IDP-09-017 five AWS services
- PASS — IDP-09-018 bounded service pagination
- PASS — IDP-09-019 account region and response isolation
- PASS — IDP-09-020 dependency relationships and cycle detection
- PASS — IDP-09-021 health requires current generation and replicas
- PASS — IDP-09-022 only configured namespaces
- PASS — IDP-09-023 rollout deadline and uncertain state
- PASS — IDP-09-024 independently approved rollback verifies restored digest and match
- PASS — IDP-09-025 remediation preview is current and read only
- PASS — IDP-09-026 keyset history bounded and scoped
- PASS — IDP-09-027 partial timeout before-apply and drift faults
- PASS — IDP-09-028 retry same operation does not duplicate mutation
- PASS — IDP-09-029 interrupted deployment observed recovery without new write
- PASS — IDP-09-044 development-only actor cannot deploy production
- PASS — IDP-09-046 concurrent worker CAS and active fencing guard

## Coordinator integration
- From repository root: inspect and apply/rebase `console/batches/batch-8/integration.patch`. It adds read-only history, health, namespaces, remediation and rollback views to the existing authorized GET target path, extends existing SQLite history, and allows optional Kubernetes diagnostics injection. It is intentionally NOT applied to shared files.
- Supply `createKubernetesDiagnostics` using the existing trusted runner and bindings when constructing Console; use `readinessRunner` at provider construction, keeping the existing process deadline and writer lock. No context is accepted from browser requests.
- AWS reader accepts trusted service-specific provider callbacks and an explicit account/region allowlist. Wire it to a server-owned project/environment binding before exposing it through HTTP. The AWS fixture is synthetic; no live adapter or AWS route is claimed. Build graph from authorized inventory only; no cross-account joins.
- Remediation preview gives resource-level reapply candidates and reason, not an exact field-by-field observed diff (SDK provides only boolean match). Rollback uses provider match contract, not independent live cluster evidence. Live Kubernetes idempotency ledger and distributed fencing are not implemented; the existing SDK CAS and host lock must be retained.
- Run after workspace build: `pnpm exec vitest run tests/console-infrastructure-batch8.test.mjs tests/console-infrastructure.test.mjs tests/infra-lifecycle.test.mjs`; also Console typecheck. Validate patch applicability, real SQLite history, HTTP grants, actual timeout, live/provider fencing as appropriate.
- Do not mark tasks closed until the coordinator verifies the applicable missing integration acceptance. No CI or workflows were modified.
