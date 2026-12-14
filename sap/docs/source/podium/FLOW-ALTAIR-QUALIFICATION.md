# Flow and Altair qualification (batches 6, 7, 11, 12)

## Threat model

Assets: identity and grants, source code, build credentials, signed artifacts, provider bindings, database credentials, backups, metadata and customer traffic. Trust boundaries: browser/API; API/journal; independent runner; trusted provider; artifact store; serving plane. All execution requires an explicitly configured host, current membership and approval, scoped immutable operation identity and independent provider observation.

| Threat | Existing or new control | Remaining verification |
|---|---|---|
| Cross-tenant reads or writes | composite scope queries and canonical grants | actual OIDC/browser adversarial suite |
| Privilege escalation or revoked grant | role/MFA and independent approval; driver reauthorization | membership revocation during dispatch |
| Supply-chain substitution | pinned commit/image digest, artifact SHA-256, scope-bound Ed25519 evidence verifier | trusted builder identity, signed SBOM and provenance pipeline |
| Untrusted build escape | isolated runner contract, frozen read-only output and no symlink artifact traversal | sandbox isolation, network policy and penetration tests |
| Credential disclosure | references instead of values, no raw provider error telemetry, enum-only fields | full log and secret-flow review |
| Wrong cloud target | host-owned binding and stable identity check | live account/namespace/IAM review |
| Duplicate or uncertain provider writes | journal, lease, host dispatch fence and unknown status | provider fencing, crash reconciliation drills |
| Destructive data action | independent approvals, retention intent and scoped backup references | verified backup/restore and deletion finalizers |

## Backend and native mobile provider boundary

The EKS driver composes the existing infrastructure package provider with a host authorization and durable dispatch guard. Default generic renderer has a fixed resource profile; a host must explicitly acknowledge actual requests/limits. Custom sizing, HPA, registry builds, signing and ECS execution are not supported by this driver. Native mobile driver selects Linux/Android or macOS/iOS and checks checkout, artifact receipt and host signing verification before publication. It does not implement actual Fastlane runners or Play/App Store APIs. OTA fails closed. Artifact discovery assumes frozen, read-only output and cannot protect a hostile mutable filesystem.

The Ed25519 verifier checks a canonical statement bound to scope, operation, source, digest, builder and issuance time, using a trusted host key. It is an opt-in primitive, not a wired signing service or full SLSA attestation.

## Operational SLOs and runbook (proposed targets)

| Signal | Proposed target / action |
|---|---|
| Control-plane availability | 99.9% monthly; page on sustained error-budget burn |
| Approved queue age | warn at 5 minutes, page at 15 minutes; verify runner availability, never bypass approval |
| Unknown outcome | page on any production event; fence worker, inspect provider, preserve evidence, reconcile before retry |
| Operation failure rate | warn above 5% over 15 minutes with sufficient sample volume |
| Restore readiness | scheduled disposable restore drill; record RPO/RTO and actual integrity results |

Telemetry emits settlement count and duration by domain/status with no tenant IDs, secrets, raw commands or errors. Exporters and alert rules must be configured and qualified. The UI totals count journal states, not live usage or billing.

## Release gate checklist

- [ ] Root frozen install and workspace build pass.
- [ ] Run `pnpm --filter @saplings/console test:delivery-qualification` after build.
- [ ] Run PostgreSQL two-pool contracts, OIDC membership and browser regressions.
- [ ] Isolated build, signing, registry, SBOM and provenance reviewed.
- [ ] EKS/ECS account, IAM, networking and health verified in disposable environments.
- [ ] Android/iOS sandbox publishing and OTA protocol qualification complete.
- [ ] Database operator compatibility, connection, backup/restore and recovery qualified.
- [ ] Capacity, security, supply-chain, SLO and rollback evidence attached.
- [ ] Independent production signoff and release evidence approved.

No boxes are marked complete merely because tests or documentation were written. No live drivers are enabled by default. No CI triggers changed; the qualification script must be connected to an approved pipeline before it becomes an enforced gate.
