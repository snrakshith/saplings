# Batch 35 engineering increment

Base: `6879b4fb366dfad1e34ceac45166f999d1cd0ced`. CI pipelines intentionally not inspected or modified.

| Task | Evidence | Status |
| --- | --- | --- |
| IDP-12-069 | Bounded per-domain aggregates, timestamps and coverage indicators in the existing storage dashboard | Verification pending |
| IDP-12-074 | Existing authorized hold/release UI; atomic SDK audit events added | Verification pending |
| IDP-12-075 | Exact eligible IDs and actor/tenant/policy/page digest; UI binds request to preview | Verification pending |
| IDP-12-076 | Regression coverage for self-review and stale preview/approval | Verification pending |
| IDP-12-077 | Export page manifest includes export ID, sequence, previous digest and page digest | Verification pending |
| IDP-12-078 | Persisted actor/tenant/domain checkpoint and explicit UI resume from downloaded page; live source changes, duplicate retries, and checkpoint cleanup still need acceptance/design | Partial |
| IDP-12-082 | 10,001 object traversal fixture; execute against built SDK | Verification pending |
| IDP-12-087–092 | Customer runtime integration for directory, invitations, subscription, invoice and integrations not implemented in this increment | Open |
| IDP-12-093 | Actor-only paginated redacted customer audit API and portal; own/peer/tenant cursor and redaction regression | Verification pending |
| IDP-12-094 | Canonical authorized ticket assignment and revision enforcement still outstanding | Open |

Tests added, not executed in this connector session. No tracker status is promoted to Closed without execution evidence. Export manifests describe live metadata pages, not a point-in-time snapshot. Existing legacy export cursors are invalidated by the new checkpoint format. Use a durable configured SDK store; checkpoint expiry is enforced on read but physical cleanup is pending.
