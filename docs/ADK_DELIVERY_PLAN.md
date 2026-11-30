# ADK delivery plan — P0–P3

Baseline: main commit 3d16e330af97c36a1adbd598084a89bf97c2ea92 (PR #28, package versioning after PR #26).
This plan supplements SAAS_TOOLKIT_ROADMAP.md and does not close release gates.

## Reconciliation
Main now contains 37 package directories. PR #26 integrated client, react,
testing, forms, state, i18n, data-grid, charts and search into starter flows.
Extend rather than duplicate these packages.

- Client/React/testing: typed session contracts, cookie adapter, bounded GET
  retries and fixtures exist. Validate SSR/cache isolation and cancellation.
- Forms/state/i18n: nested wizard validation, cross-tab replication and ICU
  catalogs exist; test failure modes, conflict semantics and accessibility.
- Data-grid: measured virtualization, server paging/sorting, retries and
  cancellation exist. Focus on pagination invariants, focus retention,
  grouping, accessibility and browser/load evidence.
- Charts: responsive bar, line, area, donut and scatter, accessible value
  selection exist. Focus on series, legends, tooltips and browser evidence.
- Search: SQLite FTS5 persistence and ACL-aware facets exist; validate
  revocation, index lifecycle, concurrency and distributed provider contracts.
- CI: pinned actions, frozen installs, lint, coverage reporting, dependency
  auditing and source scanning exist. Enforce measured coverage floors,
  harden policy checks, and evaluate remaining DevSecOps controls.

The data-grid pagination contract fix from PR #29 (P1-02) is incorporated
into this consolidated draft PR #27. Full workspace CI remains required;
no P0 gate is closed.

Remaining proposed work is not automatically a verified gap; inspect current
source and tests before each implementation batch, especially after new merges.

## Delivery queue
All 21 workstreams belong to one draft PR (#27) against main. Each row
is a proposed separately reviewable commit batch, not a separate PR.
Synchronize the integration branch with main before implementation batches.
No row is marked complete.
Prioritize P0-03/04 security and storage correctness, P0-01/02 quality and
supply-chain gaps, then P0-05/07 verification and P0-06 staging evidence.
Independent package fixes may proceed concurrently without bypassing gates.

| ID | Scope | Acceptance |
|---|---|---|
| P0-01 | CI policy hardening, measured coverage ratchet, precommit secret checks | Actual CI green; measured baseline; no fabricated coverage |
| P0-02 | SAST, DAST, SCA, IaC/container scans, SBOM, signing, trusted publishing | Enforced policies and verified provenance; external settings reviewed |
| P0-03 | SDK bounded queries, tenant isolation, database concurrency, idempotency | PostgreSQL two-tenant negative tests, crash/retry and load evidence |
| P0-04 | Kingsman and Harbor trust, MFA, credential migration, OIDC, key rotation, revocation, WAF | Protocol conformance and deployed multi-replica security tests |
| P0-05 | Testing package, fixtures, provider simulators, validation fuzzing | Vitest negative tests and reproducible integration fixtures |
| P0-06 | AWS OpenTofu VPC/EKS/RDS/Valkey/S3/IAM, Helm, TLS, backups, recovery | Plan review, staging rollout and restore drill; no production claims from templates |
| P0-07 | Observability, resilience, realtime, worker and quality engine correctness | Trace propagation, backpressure, k6 thresholds, failure injection and SLO evidence |
| P1-01 | Client and React bindings, hooks, state, forms | Typed contracts, cancellation, SSR, sign-out and cache isolation tests |
| P1-02 | Data-grid and charts | Pagination invariants, focus retention, grouping, chart series and interaction, accessibility and Playwright |
| P1-03 | i18n, UI core, icons, Murphi web/native | RTL, translation fallback, contrast, SSR and native device acceptance; rights review |
| P1-04 | CLI scaffolding, console, starter templates, codemods, compatibility docs | Generated apps build and pass E2E; upgrade fixture |
| P1-05 | Search, cache, distributed locks, remote config, Miner | Tenant-scoped indexes, fencing, rollback, sticky assignments and consent tests |
| P1-06 | Billing, entitlements, notifications, tenancy, administration, branding, onboarding | Provider sandbox, lifecycle and authorization acceptance |
| P1-07 | Adapters, middleware, utils, catalog | AWS SQS/EventBridge/KMS/Secrets Manager, framework adapters, tree-shaking and evidence metadata |
| P1-08 | Build graph, GitOps, preview environments | Affected builds and isolated preview lifecycle validated |
| P2-01 | Collaboration and offline synchronization | Conflict resolution, revocation, bounded persistence and reconnect tests |
| P2-02 | Documents and AI | Safe templating, export limits, provider contracts, structured outputs and tenant budgets |
| P2-03 | Integrations, webhooks, events and workflows | OAuth lifecycle, replay protection, durable checkpoints and compensation |
| P2-04 | Governance, compliance, FinOps, policy engine | Retention/legal hold, evidence export, cost attribution and consistent authorization |
| P3-01 | Plugin SDK and marketplace | Versioned contracts, permissions, isolation, signing and revocation |
| P3-02 | Additional language SDKs and cloud adapters | Contract compatibility and provider-specific acceptance |

## Definition of done
Each implementation batch must document public contracts, migration, threat
model where applicable, unit/integration tests, operational guidance and
remaining limitations. Use Vitest and Playwright where applicable. Keep
provider-dependent features fail closed and distinguish local tests from live
evidence. Do not merge automatically or mark production gates closed without
accepted evidence. Preserve compatibility and avoid duplicate package ownership.
Keep the consolidated PR in draft until all agreed workstreams have been
implemented or explicitly dispositioned with evidence, and the full suite
has passed. External production gates remain tracked separately.

## External dependencies
Repository protection, npm trust configuration, AWS credentials and staging,
payment sandboxes, independent audit and native devices require authorized
environments. Track these as blocked until evidence exists.
