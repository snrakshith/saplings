# T06 — Database provisioning and connectivity closure

Independent draft review branch from main `8a1644c51b62fd9be978c3eaf95dec9686ba9949`. T06 owns PFA-08-01 through PFA-08-15. Shared roadmap, worker routing, repositories, package scripts and T07 lifecycle files remain unchanged; integration-owner review is required.

## Baseline and remaining gates

6 Implemented, 9 Partial, 0 Planned (40%). No status advancement in this first slice.

| Task | Status | Remaining closure |
|---|---|---|
| PFA-08-01 | Implemented | Retain offering catalog tests |
| PFA-08-02 | Implemented | Retain engine schema tests |
| PFA-08-03 | Implemented | Reuse scope/namespace UID registry |
| PFA-08-04 | Partial | CNPG operator compatibility, fenced create and read-back qualification |
| PFA-08-05 | Implemented | Retain PostgreSQL readiness regression |
| PFA-08-06 | Implemented | Retain MongoDB create adapter regression |
| PFA-08-07 | Implemented | Retain MongoDB native readiness regression |
| PFA-08-08 | Partial | Select reviewed pinned Valkey operator, implement actual CRD adapter and native TLS qualification |
| PFA-08-09 | Partial | Reviewed Kafka operator/topic/principal adapter and least-privilege ACLs |
| PFA-08-10 | Partial | Default-deny network policy and scoped allow rules; CNI enforcement qualification |
| PFA-08-11 | Partial | Initial scoped endpoint/TLS admission gate added; wire operator profiles, CA resolution and concrete native clients |
| PFA-08-12 | Partial | Engine-specific least-privilege issuance, durable idempotency and revocation |
| PFA-08-13 | Partial | Persist application binding CAS, integrate workload secret references and verify revocation |
| PFA-08-14 | Partial | Durable quota admission and plan validation under concurrent requests |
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
