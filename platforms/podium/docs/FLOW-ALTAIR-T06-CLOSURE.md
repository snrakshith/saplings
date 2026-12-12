# T06 — Database provisioning and connectivity closure

Independent draft review branch from main `8a1644c51b62fd9be978c3eaf95dec9686ba9949`. T06 owns PFA-08-01 through PFA-08-15. Shared roadmap, worker routing, repositories, package scripts and T07 lifecycle files remain unchanged; integration-owner review is required.

## Baseline and remaining gates

Baseline: 6 Implemented, 9 Partial, 0 Planned (40%). Current track assessment: 7 development-implemented, 8 Partial (46.7%); PFA-08-14 has canonical serialized admission in both stores and focused regressions authored. Canonical roadmap reconciliation and execution evidence remain pending.

| Task | Status | Remaining closure |
|---|---|---|
| PFA-08-01 | Implemented | Retain offering catalog tests |
| PFA-08-02 | Implemented | Retain engine schema tests |
| PFA-08-03 | Implemented | Reuse scope/namespace UID registry |
| PFA-08-04 | Partial | Hardened canonical CNPG adapter validation and identity read-back; reviewed deployment compatibility, host composition and qualification remain |
| PFA-08-05 | Implemented | Retain PostgreSQL readiness regression |
| PFA-08-06 | Implemented | Retain MongoDB create adapter regression |
| PFA-08-07 | Implemented | Retain MongoDB native readiness regression |
| PFA-08-08 | Partial | Concrete SAP Valkey v1alpha1 port composes existing driver; installed version, reviewed image/chart, native TLS, host wiring and operator qualification remain |
| PFA-08-09 | Partial | Concrete Strimzi topic/TLS user adapter added; host registration, native ACL/connection evidence and qualified deployed operator remain |
| PFA-08-10 | Partial | Resource-specific network policy renderer added; operator pod labels, fenced application, competing-policy audit and actual CNI enforcement remain |
| PFA-08-11 | Partial | Initial scoped endpoint/TLS admission gate added; wire operator profiles, CA resolution and concrete native clients |
| PFA-08-12 | Partial | Engine-specific least-privilege issuance, durable idempotency and revocation |
| PFA-08-13 | Partial | Persist application binding CAS, integrate workload secret references and verify revocation |
| PFA-08-14 | Implemented (development; pending verification) | Existing runtimePlan, admitRuntimePlan and enforceRuntimeQuota are wired into SQLite BEGIN IMMEDIATE and PostgreSQL tenant-row locking. Added database-specific SQLite and PostgreSQL concurrency regressions. Canonical roadmap update and executed suite pending. |
| PFA-08-15 | Partial | Native client connectivity and negative isolation tests for all four engines |

## Initial implementation: PFA-08-11

`src/server/altair/database-endpoint.ts` reuses the existing provisioner namespace identity registry and delivery secret-reference validator. It accepts only host-reviewed internal ClusterIP service profiles, requires exact namespace/service UID and operation ownership, uses canonical cluster-local DNS, requires hostname-verified TLS, checks native connectivity via an explicit host port, and rechecks authorization, namespace identity and service identity after the probe. It returns reference-only connection metadata, not credentials. The host is responsible for trusted profile and observation provenance, namespace verification, scoped CA and credential resolution, native protocol-specific probes, bounded timeouts, and enforced network isolation. Kafka and MongoDB multi-node/advertised endpoint validation remains an adapter requirement; this gate alone is not a complete cluster topology validator. No live operator actions enabled.

Six focused regression cases in `tests/t06-database-endpoint.test.mjs` cover four engines, foreign scope and namespace replacement, invalid profiles, externally exposed or wrong services, TLS/authorization failure, replacement and abort.

After a workspace build, run from platforms/podium:

```sh
node --test tests/t06-database-endpoint.test.mjs
```

Tests are authored, not executed against the full workspace. No production qualification claimed.

## Independent implementation batches

1. Operator adapters: PFA-08-04, 08, 09. Extend existing CNPG and Valkey ports, select a reviewed Kafka operator; no guessed CRDs.
2. Secure connectivity: PFA-08-10, 11, 15. Network policy, native clients, CA/endpoint verification and isolated positive/negative qualification.
3. Credentials and application binding: PFA-08-12, 13. Reuse existing application-binding and delivery secret-binding contracts, request-key idempotency, versioned CAS and revocation.
4. Admission: PFA-08-14. Reuse canonical plan and quota primitives, durable concurrency-safe reservations.

Integration owner applies shared wiring and suite registration only after review. Update canonical task status after actual composition and acceptance, not fixture-only evidence.

## Iteration 2 — operator, network and quota closure

- PFA-08-09: createKafkaProvisioner renders and creates exact operation-owned KafkaTopic/KafkaUser resources, mTLS and literal topic/group ACLs, dry-runs before writes, rechecks scope and namespace, denies unmanaged targets, retains partial pair as unknown, verifies observed generation/readiness and independent native evidence. Schema profile is explicitly pinned to Strimzi 0.45.0 as a reviewed compatibility example, not a recommendation to deploy that version today. Operator support/security review and actual cluster qualification remain required. Reference: https://strimzi.io/docs/operators/0.45.0/configuring and https://strimzi.io/docs/operators/0.45.0/deploying .
- PFA-08-10: renderDatabaseNetworkPolicy creates a resource-specific ingress/egress policy from host-owned selectors, with exact namespace/pod matches and bounded TCP ports. Additive Kubernetes policies, DNS, replication, operator access and actual CNI enforcement must be qualified; not wired to an applying host yet.
- PFA-08-14: source audit found the existing durable quota implementation already called under serialized transactions in SQLite and PostgreSQL, with canonical validation and active/unknown/succeeded reservations. No duplicate quota layer. Added storage/Kafka boundary and cancellation tests in SQLite plus two-repository PostgreSQL storage race. Development implementation assessed complete; actual new tests not executed. No live consumption/billing or capacity qualification implied.

Run after build (from platforms/podium):

```sh
node --test tests/t06-database-endpoint.test.mjs tests/t06-operator-network.test.mjs tests/t06-database-quota.test.mjs
```

Run the existing PostgreSQL runtime delivery contract with a disposable database and independent peer pool. Shared roadmap, worker wiring and package scripts intentionally unchanged. Remaining eight partial tasks require integration or functionality; do not treat unbound modules as completed.

## Iteration 3 — concrete Valkey port and CNPG hardening

- PFA-08-08: selected SAP Valkey API compatibility profile 0.1.14, based on the published API and operator README. Added create-only `createSapValkeyOperator` implementing the existing ValkeyOperatorPort, with exact namespace UID, scoped binding-secret name, TLS issuer, persistent storage, pod labels, three-node sentinel mode and read-back. Two-node standard remains primary/read replica (not HA failover); independent native/topology qualification remains required. The profile is not a deployment recommendation or a claim of compatibility in the actual cluster. References: https://pkg.go.dev/github.com/sap/valkey-operator@v0.1.14 and https://github.com/SAP/valkey-operator/blob/main/README.md .
- PFA-08-04: canonical PostgreSQL adapter now validates engine plan/tier/size/name at the provider boundary, reuses the scoped namespace helper, rejects wrong API version, checks cancellation before write and rechecks resource UID, authorization, namespace and readiness after native verification. Actual installed operator qualification and existing host integration still need evidence.
- Added three focused contract regressions in `tests/t06-valkey-postgres.test.mjs`. Tests not run in workspace. No shared router changes or live actions.
