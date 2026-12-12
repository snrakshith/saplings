# T01 — foundation and persistence increment

Base: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` (merged PR #131). Scope: batches 1 and 3, eight Partial tasks. No other track status changes. This is a development increment, not a qualification report.

| Task | Change / remaining gate |
| --- | --- |
| PFA-01-09 | Broadened text-path audit to additional build, database and script formats and Windows separators. Full tracked-text audit and obsolete-reference remediation outstanding. |
| PFA-01-12 | Existing canonical dashboard retained. Remaining service/application metadata and staged rollout UI plus integrated browser verification outstanding; coordinate T05/T09. |
| PFA-01-13 | Existing authorized routes retained; SDK transition and reconciliation guards hardened. Remaining OTA serving and concrete lifecycle provider behavior outstanding; coordinate owning tracks. |
| PFA-01-15 | Expanded regression inputs; full frozen install/build, browser and isolated PostgreSQL verification outstanding. |
| PFA-03-03 | Added journal domain/kind, lease, independent approval and event shape invariants plus inventory/activity indexes; SQLite write guards and PostgreSQL constraints. Other delivery-provider persistence remains open. |
| PFA-03-04 | Registered additive migration 21 without modifying historical migration digests. Run reviewed disposable database migration and upgrade qualification before rollout. Invalid existing rows must be investigated, never silently repaired. |
| PFA-03-07 | PostgreSQL reconciliation alias now delegates to the canonical scoped SDK method; revision guards apply to transitions. Further consumer inventory and end-to-end verification outstanding. |
| PFA-03-15 | PostgreSQL contract now tests concurrent migration, invalid direct SQL, stale lease after repository recreation, same-scope idempotency and cross-environment denial. Full crash/restart and dual-store verification outstanding. |

Run from a clean checkout: `pnpm install --frozen-lockfile`, `pnpm run verify:podium-delivery-parity`, and the existing manual disposable PostgreSQL qualification. No live resource access or CI trigger changes. Tests authored, execution not established at commit time. Do not mark any of the eight tasks Implemented solely from this increment. Baseline: T01 22/30, overall 99/180 (55%), 81 Partial, zero Planned.

## SQLite recovery regression

Added a file-backed SQLite test that closes and reopens the journal after an in-flight claim, advances the test clock beyond the lease, checks the unknown outcome, rejects stale settlement and confirms idempotency and cross-environment isolation. Direct SQL invalid lease, self-approval, wrong-domain and malformed-event writes are rejected. This test is authored, not executed. Local environment check: Node v22.16.0, pnpm unavailable, GitHub DNS resolution failed. Full workspace and disposable PostgreSQL qualification remain outstanding.
