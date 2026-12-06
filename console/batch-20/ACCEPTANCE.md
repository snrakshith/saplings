# Batch 20 implementation evidence

Assigned scope: IDP-05-033 through IDP-05-047 only. The implementation includes actual source and independent Vitest test cases. This document is not a replacement for the canonical engineering tracker. Three isolated Node 22.16.0 node:test regressions passed against the final audit and backup source blobs (see evidence below); full Vitest/HTTP and deployment acceptance remains unexecuted. No CI troubleshooting, workflow changes, public bind, or live provider acceptance.

- Tracing: existing Saplings observability HTTP helper with fixed allowlisted route templates; tenant-provider operation spans. The Node SDK starts with a host-configured OTLP endpoint, and application-service fetches have a bounded span as well. Exporter and other provider path acceptance remain outstanding.
- Audit: local append-only audit table is the durable source; per-destination checkpoint advances only after HTTPS acknowledgment. Receiver must atomically deduplicate request phase. Retry, lost acknowledgement, and HTTPS validation tests included. Receiver durability, lag monitoring and operational failover remain outstanding.
- Snapshot: Node SQLite backup, encrypted private artifact, checksum, exact schema reference validation and bounded retention; tests include wrong key, tampering, incompatible schema and retention. Offline recovery writes only a new private file after validation. Actual recovery drill remains open.
- Deployment: disabled-by-default private chart, security, resources, probes, bounded network selectors, PDB and staged shared-hosting values. Public ingress and multi-pod SQLite deployment are hard-blocked. No cluster or image validation claimed.
- Session: integration test routes login and callback between two Console app instances using two connections to the same local SQLite database, verifies access on both and cross-instance logout. This is not separate pod or distributed database acceptance.

Narrow local acceptance demonstrated for IDP-05-034–038; IDP-05-039 and 045 have documentation and guarded configuration, but the full recovery drill and public deployment gate remain unverified. Other rows await integrated tests or shared-hosting work. Canonical status should be reconciled with other concurrent batches on the common PR; do not mark rows closed based only on code presence.

## Local test evidence

- Initial backup implementation Git blob `35f32f6d288bff03811e75314a2725a2109ad396` and audit implementation blob `9c9d1decfbdcb04951d6ec0326bb649d5732e3e5` matched the local tested sources byte-for-byte. Node 22.16.0, native node:test equivalents: 3 passed, 0 failed. The audit test used the canonical audit table and append-only trigger subset; backup test used a temporary WAL fixture. The extended recovery implementation blob `bca9cc64f01464132824d1f5bd4ae1583713b324` also matched the local tested source byte-for-byte; the same 3 regressions passed again, including recovery to a new file, restored data and overwrite denial. No live provider or full repository claims.

## PR #100 private pod drain follow-up

PR #100 1515799: private chart enforces single-replica minAvailable=1 and at least 60 seconds termination grace for existing 45-second shutdown deadline. Multi-replica durable runtime and failover acceptance still blocked; no public ingress or HA claim.

IDP-05-040 remains Partial: public ingress render gate deliberately retained. Current batch 13 Verification pending, 2 Partial. Helm and deployment acceptance not executed.


## PR #100 backend and network guard follow-up

- IDP-05-040: PR #100 e52c7aa: explicit SQLite backend and loopback bind, nonempty peer selector checks. Existing TLS ingress, secret and probe shape preserved, public ingress remains hard-blocked; trusted shared ingress/runtime cutover not implemented. Partial.
- IDP-05-044: PR #100 e52c7aa: explicit backend gate prevents falsely advertising PostgreSQL or multi-replica readiness; existing single-pod drain/PDB preserved. Multi-replica runtime, worker fencing and failover acceptance remain Partial.

Public ingress and multi-replica mode remain disabled. Render/test with Helm after checkout; no cluster or Helm execution performed.


## PR #100 private shared HTTPS and host coordination follow-up

- IDP-05-040: PR #100 1f3aaee, aeca876: opt-in private single-replica HTTPS edge, ClusterIP Service, mounted TLS secret, exact origin/peer validation, probes and private Gateway API HTTPRoute/BackendTLSPolicy. Two isolated exact-source Node 22 cases passed including actual certificate-verified HTTPS to loopback HTTP; focused strict typecheck passed with HostingConfig type stub. Helm render/controller/browser acceptance pending. Verification pending for bounded private shared-hosting profile; public ingress remains hard-blocked.
- IDP-05-044: PR #100 aeca876, 2a71c25: PostgreSQL DB-clock leases, monotonic fencing tokens for internal writes, durable shared ingress cap with policy binding, two-pool contract runner submitted. Current runtime rejects PostgreSQL selection, chart still enforces a single SQLite writer and PDB. Full multi-replica durable runtime, external worker fencing and failover remain Partial.

Current Batch 20: 14 Verification pending and 1 Partial. Render the private profile and optional private Gateway configuration using Helm with actual existing secrets/PVC/private peer CIDRs. Check controller Accepted/ResolvedRefs, backend CA verification, enterprise browser flow, cookie/CSRF and graceful drain in isolated staging. `node --test console/test/private-tls-edge-contract.mjs` after build uses OpenSSL and real loopback HTTPS; isolated source-equivalent contract passed locally. Public Ingress and multi-replica SQLite remain forbidden. Worker lease expiry is not proof of external worker termination; provider-native fencing still required. No HA claim.


## PR #100 async shared ingress and audit drain follow-up

PR #100 f49943a: shared ingress budget boundary now accepts async durable implementations, and audit outcome promises participate in request drain; PostgreSQL audit delivery coordinates checkpoint CAS across hosts. PostgreSQL runtime is not selected; all-writer distributed integration, external worker fencing and multi-pod failover remain Partial.

Private single-writer chart and public/HA gates remain intact. The shared ingress boundary can consume a PostgreSQL-backed async budget after all domains share the durable runtime. Audit outcomes are tracked through drain and sink delivery uses CAS cursor. Do not enable mixed runtime or multi-replica SQLite. Batch 20: 14 Verification pending, 1 Partial.


## PR #100 database-only fenced worker tick

PR #100 ffab7d3: reusable PostgreSQL database-only fenced worker tick and disposable coordination contract submitted. Existing async ingress, audit drain and single-writer private profile retained. Full all-domain PostgreSQL startup/cutover, external side-effect fencing, multi-replica deployment and failover remain Partial; no HA activation or acceptance.

Run the disposable PostgreSQL coordination contract after build. Do not use the fenced callback to perform external side effects. Batch 20 remains 14 Verification pending, 1 Partial until the full active repository cutover and replica/failover acceptance.


## PR #100 catalog/team route drain follow-up

PR #100 bd464d1: async team and catalog route work, including ownership audit, now participates in request drain. Existing single-replica guard retained. Full PostgreSQL cutover, provider fencing, HA and failover remain Partial.

No multi-replica activation or verification. Current Batch 20 remains 14 Verification pending and 1 Partial.
