# Batch 20 implementation evidence

Assigned scope: IDP-05-033 through IDP-05-047 only. The implementation includes actual source and independent Vitest test cases. This document is not a replacement for the canonical engineering tracker. Tests are submitted for execution, not claimed passed. No CI troubleshooting, workflow changes, public bind, or live provider acceptance.

- Tracing: existing Saplings observability HTTP helper with fixed allowlisted route templates; tenant-provider operation spans. Requires an installed OpenTelemetry SDK/exporter (host preload); other provider paths and exporter acceptance remain outstanding.
- Audit: local append-only audit table is the durable source; per-destination checkpoint advances only after HTTPS acknowledgment. Receiver must atomically deduplicate request phase. Retry, lost acknowledgement, and HTTPS validation tests included. Receiver durability, lag monitoring and operational failover remain outstanding.
- Snapshot: Node SQLite backup, encrypted private artifact, checksum, exact schema reference validation and bounded retention; tests include wrong key, tampering, incompatible schema and retention. Restore extraction and actual recovery drill remain open.
- Deployment: disabled-by-default private chart, security, resources, probes, bounded network selectors, PDB and staged shared-hosting values. Public ingress and multi-pod SQLite deployment are hard-blocked. No cluster or image validation claimed.
- Session: integration test routes login and callback between two Console app instances using two connections to the same local SQLite database, verifies access on both and cross-instance logout. This is not separate pod or distributed database acceptance.

Do not close rows based only on code presence; canonical status remains unchanged pending independent execution and scope reconciliation.
