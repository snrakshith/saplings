# PR #98 — consolidated engineering audit, 2026-12-06

> Historical, commit-scoped audit. Not current implementation or readiness evidence. Use the [canonical task checklist](CONSOLE_IDP_ENGINEERING_CHECKLIST.md), [execution backlog](CONSOLE_IDP_BATCH_PENDING_BACKLOG.md) and [Podium engineering records](../platforms/podium/docs/FLOW-ALTAIR-ROADMAP.md) for their respective scopes. The original task-level observations remain intact.

Audit baseline: `4a8d3a9eb91496e31af13efa0a391440653e5fea`. Scope: 668 canonical tasks, 45 batches. PR #98 consolidates batches 26–45; earlier batches are inherited. This is a complete inventory reconciliation, not a complete source/runtime acceptance audit. No CI troubleshooting or runtime tests performed.

## Batch status reconciliation

| Batch | Total | Closed (historical) | Verification pending | Open | Partial | Needs enhancement | External blocked |
|---|---:|---:|---:|---:|---:|---:|---:|
| 01 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 02 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 03 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 04 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 05 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 06 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 07 | 15 | 11 | 3 | 0 | 1 | 0 | 0 |
| 08 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 09 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 10 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 11 | 15 | 11 | 4 | 0 | 0 | 0 | 0 |
| 12 | 15 | 0 | 1 | 14 | 0 | 0 | 0 |
| 13 | 15 | 0 | 4 | 11 | 0 | 0 | 0 |
| 14 | 15 | 0 | 7 | 8 | 0 | 0 | 0 |
| 15 | 15 | 0 | 9 | 6 | 0 | 0 | 0 |
| 16 | 15 | 1 | 2 | 12 | 0 | 0 | 0 |
| 17 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 18 | 15 | 1 | 0 | 14 | 0 | 0 | 0 |
| 19 | 15 | 7 | 8 | 0 | 0 | 0 | 0 |
| 20 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 21 | 15 | 3 | 12 | 0 | 0 | 0 | 0 |
| 22 | 15 | 0 | 5 | 10 | 0 | 0 | 0 |
| 23 | 15 | 0 | 15 | 0 | 0 | 0 | 0 |
| 24 | 15 | 0 | 1 | 14 | 0 | 0 | 0 |
| 25 | 15 | 0 | 15 | 0 | 0 | 0 | 0 |
| 26 | 15 | 0 | 12 | 0 | 2 | 1 | 0 |
| 27 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 28 | 15 | 0 | 1 | 14 | 0 | 0 | 0 |
| 29 | 15 | 0 | 0 | 14 | 0 | 1 | 0 |
| 30 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 31 | 15 | 0 | 2 | 13 | 0 | 0 | 0 |
| 32 | 15 | 0 | 0 | 15 | 0 | 0 | 0 |
| 33 | 15 | 0 | 2 | 13 | 0 | 0 | 0 |
| 34 | 15 | 0 | 2 | 13 | 0 | 0 | 0 |
| 35 | 15 | 0 | 1 | 14 | 0 | 0 | 0 |
| 36 | 15 | 0 | 0 | 14 | 0 | 0 | 1 |
| 37 | 15 | 0 | 0 | 0 | 0 | 0 | 15 |
| 38 | 15 | 10 | 0 | 0 | 0 | 0 | 5 |
| 39 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 40 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 41 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 42 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 43 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 44 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| 45 | 8 | 8 | 0 | 0 | 0 | 0 | 0 |
| Total | 668 | 232 | 106 | 304 | 3 | 2 | 21 |

All 668 IDs unique and present in both trackers; immutable task fields agree. HTML status/evidence agrees with Markdown. The batch plan is a pinned historical snapshot, not a second current-status tracker.

## Findings and actions

- Seven standalone Node test suites outside default Vitest discovery now have an explicit command: `pnpm --filter @saplings/console run test:engineering:node` (463adcdb, 9a620277). Run after building workspace and console. Execution not verified.
- IDP-03-021: actual identity/config inverse drivers and live acceptance remain.
- IDP-09-007: direct AWS credential/provider discovery remains.
- IDP-09-010: proposal and artifact link are persisted separately in infrastructure route; atomic persistence and rollback linkage remain. Existing guard fails closed; do not bypass it.
- IDP-09-012: host preflight contract exists; concrete provider checks and live acceptance remain.
- IDP-11-001: actual provider setup and live validation remain.
- Batch 26 acceptance notes also identify plan-state recovery and bounded retention as outstanding.
- 304 Open statuses require source-level reconciliation, not blanket promotion; 106 verification pending require exact-head reproducible evidence. Historical closure does not establish regression-free integration. 21 external tasks require real provider acceptance.

## Task-level audit queue

Every task below is mapped to its canonical status; no individual code or runtime verification is implied by inclusion. For each, inspect implementation, negative-path tests, exact-head execution and external dependency where relevant before changing status.

| Batch | ID | Priority | Status | Acceptance criterion |
|---|---|---|---|---|
| 01 | IDP-04-024 | P0 | Closed | Stable team ID and owner metadata |
| 01 | IDP-04-025 | P0 | Closed | Authorized bounded project/team listing |
| 01 | IDP-04-026 | P0 | Closed | Expiring one-time invitation scoped to team |
| 01 | IDP-04-027 | P0 | Closed | Token replay and foreign recipient denied |
| 01 | IDP-04-028 | P0 | Closed | Pending invite invalidated |
| 01 | IDP-04-029 | P0 | Closed | Canonical policy maps role to grants |
| 01 | IDP-04-030 | P0 | Closed | Last owner cannot be removed |
| 01 | IDP-04-031 | P0 | Closed | Independent approval and CAS |
| 01 | IDP-04-032 | P0 | Closed | Explicit permissions and bounded names |
| 01 | IDP-04-033 | P0 | Closed | Existing grant impact preview and audit |
| 01 | IDP-04-034 | P0 | Closed | Active assignments prevent unsafe archive |
| 01 | IDP-04-035 | P0 | Closed | No privilege beyond assigner's authority |
| 01 | IDP-04-036 | P0 | Closed | Explicit deny wins over inherited allow |
| 01 | IDP-04-037 | P0 | Closed | Inherited and direct permissions distinguished |
| 01 | IDP-04-046 | P0 | Closed | Editor cannot create admin equivalent |
| 02 | IDP-01-007 | P0 | Closed | Invalid stage transition returns conflict |
| 02 | IDP-01-008 | P0 | Closed | App ID survives release version changes |
| 02 | IDP-01-009 | P0 | Closed | Only authorized team owns application |
| 02 | IDP-01-010 | P1 | Closed | Validated metadata searchable |
| 02 | IDP-01-021 | P0 | Closed | Tenant association verified for selected project |
| 02 | IDP-01-023 | P0 | Closed | Repeat request returns same operation |
| 02 | IDP-01-024 | P0 | Closed | Every stage stores status and evidence |
| 02 | IDP-01-025 | P0 | Closed | Concurrent worker cannot double execute |
| 02 | IDP-01-026 | P0 | Closed | Timed-out operation stays recoverable |
| 02 | IDP-01-027 | P0 | Closed | Permanent errors not retried |
| 02 | IDP-01-028 | P0 | Closed | Completed side effects not duplicated |
| 02 | IDP-01-029 | P0 | Closed | No new action after cancellation |
| 02 | IDP-01-036 | P0 | Closed | Stable cursor and project filter |
| 02 | IDP-01-037 | P1 | Closed | Search bounded and tenant-safe |
| 02 | IDP-01-043 | P0 | Closed | Invalid edges rejected independently |
| 03 | IDP-07-007 | P1 | Closed | Event names, versions and allowed properties |
| 03 | IDP-07-008 | P1 | Closed | Unknown or incompatible payload rejected |
| 03 | IDP-07-010 | P1 | Closed | Repeatable users/events and time windows |
| 03 | IDP-07-011 | P1 | Closed | Duplicate events not counted twice |
| 03 | IDP-07-012 | P1 | Closed | Oversized properties and batch rejected |
| 03 | IDP-07-013 | P1 | Closed | Disallowed PII excluded |
| 03 | IDP-07-014 | P1 | Closed | Retryable errors and rejected counts visible |
| 03 | IDP-07-016 | P1 | Closed | Owner and project scope enforced |
| 03 | IDP-07-017 | P1 | Closed | Concurrent edit conflict |
| 03 | IDP-07-018 | P1 | Closed | Approved KPI and report kinds only |
| 03 | IDP-07-020 | P1 | Closed | Deterministic fixture matches expected count |
| 03 | IDP-07-021 | P1 | Closed | Distinct subject counts validated |
| 03 | IDP-07-022 | P1 | Closed | Defined first-value event and denominator |
| 03 | IDP-07-026 | P1 | Closed | Zero-event buckets shown correctly |
| 03 | IDP-07-047 | P1 | Closed | Concurrent writer conflict |
| 04 | IDP-08-011 | P1 | Closed | Public/private namespace and owner defined |
| 04 | IDP-08-012 | P1 | Closed | Schema revision linked to draft |
| 04 | IDP-08-013 | P1 | Closed | Breaking changes flagged before approval |
| 04 | IDP-08-015 | P1 | Closed | Search only authorized document |
| 04 | IDP-08-023 | P1 | Closed | Bounded deterministic percentage assignment |
| 04 | IDP-08-025 | P1 | Closed | Fixture subjects evaluated without mutation |
| 04 | IDP-08-026 | P1 | Closed | Deny rule overrides broad rollout |
| 04 | IDP-08-035 | P1 | Closed | Offline client receives safe default |
| 04 | IDP-08-036 | P1 | Closed | ETag and expiry behavior correct |
| 04 | IDP-08-038 | P1 | Closed | Bounded immutable published history |
| 04 | IDP-08-040 | P1 | Closed | Imported content validated before draft |
| 04 | IDP-08-041 | P0 | Closed | Sensitive values rejected or flagged |
| 04 | IDP-08-042 | P1 | Closed | Exactly one valid revision wins |
| 04 | IDP-08-044 | P1 | Closed | Same subject consistently assigned |
| 04 | IDP-08-045 | P1 | Closed | Foreign tenant cannot evaluate private config |
| 05 | IDP-10-012 | P1 | Closed | Metric, threshold, source, timestamp, scope |
| 05 | IDP-10-013 | P1 | Closed | Changes reviewed and audited |
| 05 | IDP-10-014 | P1 | Closed | Authorized thresholds without gate bypass |
| 05 | IDP-10-015 | P1 | Closed | Unknown never green |
| 05 | IDP-10-016 | P1 | Closed | Evidence age and source visible |
| 05 | IDP-10-017 | P1 | Closed | Wrong digest rejected |
| 05 | IDP-10-018 | P0 | Closed | Trusted issuer/key and exact subject digest |
| 05 | IDP-10-019 | P1 | Closed | Old valid attestations verifiable per policy |
| 05 | IDP-10-020 | P1 | Closed | Deterministic signed and tampered samples |
| 05 | IDP-10-037 | P1 | Closed | Exact commit and suite scope preserved |
| 05 | IDP-10-039 | P1 | Closed | Fixture/environment and measurement recorded |
| 05 | IDP-10-040 | P1 | Closed | Compare comparable measurements only |
| 05 | IDP-10-043 | P1 | Closed | Source-bound evidence and policy revision |
| 05 | IDP-10-045 | P0 | Closed | Reject invalid signature and stale claim |
| 05 | IDP-10-047 | P1 | Closed | Repository scope enforced |
| 06 | IDP-11-005 | P1 | Closed | Package, version, category and capability IDs |
| 06 | IDP-11-006 | P1 | Closed | Unsupported runtime/version rejected |
| 06 | IDP-11-007 | P1 | Closed | Required fields and secret references defined |
| 06 | IDP-11-008 | P1 | Closed | Revision-fenced metadata and validation |
| 06 | IDP-11-009 | P1 | Closed | Exact reviewed config digest |
| 06 | IDP-11-010 | P1 | Closed | No raw secret sent to console |
| 06 | IDP-11-011 | P1 | Closed | Fixed endpoint, timeout and sanitized result |
| 06 | IDP-11-012 | P1 | Closed | Healthy, unavailable, unauthorized and timeout fixtures |
| 06 | IDP-11-013 | P1 | Closed | Bounded timestamped observations |
| 06 | IDP-11-014 | P1 | Closed | Stale status unknown |
| 06 | IDP-11-015 | P1 | Closed | Actual supported actions distinguished from planned |
| 06 | IDP-11-016 | P1 | Closed | Configured, active, degraded, revoked states |
| 06 | IDP-11-027 | P2 | Closed | Scope, config revision and decisions |
| 06 | IDP-11-028 | P2 | Closed | Filter implementation and verification state |
| 06 | IDP-11-045 | P1 | Closed | No secret value in failures |
| 07 | IDP-03-014 | P0 | Verification pending | Empty, active, suspended and failure cases deterministic |
| 07 | IDP-03-015 | P0 | Closed | Persist operation key and input digest |
| 07 | IDP-03-016 | P0 | Closed | Actor, target and operation linked |
| 07 | IDP-03-021 | P0 | Partial | Partial identity or config creation recoverable |
| 07 | IDP-03-022 | P0 | Closed | Identity, entitlement and runtime checks explicit |
| 07 | IDP-03-023 | P0 | Verification pending | Suspended tenant denied on all protected writes |
| 07 | IDP-03-024 | P0 | Verification pending | Existing tokens cannot bypass status |
| 07 | IDP-03-025 | P0 | Closed | Runtime requests denied after suspension |
| 07 | IDP-03-026 | P0 | Closed | Only intended tenant and valid prerequisites restored |
| 07 | IDP-03-027 | P0 | Closed | Bounded reason stored in audit |
| 07 | IDP-03-028 | P1 | Closed | Paged transition evidence |
| 07 | IDP-03-030 | P0 | Closed | Host-supported regions only |
| 07 | IDP-03-031 | P0 | Closed | Existing entitlements and metering initialized |
| 07 | IDP-03-032 | P0 | Closed | Owner invitation scoped to tenant |
| 07 | IDP-03-033 | P0 | Closed | Repeated setup does not duplicate memberships |
| 08 | IDP-09-017 | P1 | Open | VPC, subnet, EC2, EKS and RDS sample records |
| 08 | IDP-09-018 | P1 | Open | Bounded service-specific cursors |
| 08 | IDP-09-019 | P1 | Open | Unconfigured account denied |
| 08 | IDP-09-020 | P1 | Open | Network, cluster and workload relationships |
| 08 | IDP-09-021 | P1 | Open | Observed generation and status mapped |
| 08 | IDP-09-022 | P1 | Open | Only configured namespaces visible |
| 08 | IDP-09-023 | P1 | Open | Failed readiness recorded, not marked deployed |
| 08 | IDP-09-024 | P1 | Open | Restored workload digest and health observed |
| 08 | IDP-09-025 | P1 | Open | Diff and remediation reason reviewed |
| 08 | IDP-09-026 | P1 | Open | Bounded audit and operation history |
| 08 | IDP-09-027 | P1 | Open | Partial apply, timeout and drift fixtures |
| 08 | IDP-09-028 | P1 | Open | Retry cannot duplicate deployment |
| 08 | IDP-09-029 | P1 | Open | Recovery uses observed state |
| 08 | IDP-09-044 | P1 | Open | Production inaccessible to dev-only grant |
| 08 | IDP-09-046 | P0 | Open | Duplicate execution prevented |
| 09 | IDP-06-018 | P0 | Open | Unregistered reviewed template downloadable |
| 09 | IDP-06-019 | P0 | Open | Version and source commit bound to profile |
| 09 | IDP-06-020 | P0 | Open | Only reviewed versions listed for golden path |
| 09 | IDP-06-021 | P0 | Open | Deprecated template warns and replacement shown |
| 09 | IDP-06-022 | P0 | Open | Supported Node/pnpm and package versions recorded |
| 09 | IDP-06-023 | P0 | Open | Required and optional capabilities shown |
| 09 | IDP-06-024 | P0 | Open | Canonical validation errors surfaced |
| 09 | IDP-06-025 | P0 | Open | README and setup instructions available |
| 09 | IDP-06-031 | P0 | Open | Old template update steps documented |
| 09 | IDP-06-032 | P2 | Open | Profile and capability filtering |
| 09 | IDP-06-033 | P2 | Open | No source contents or developer secrets recorded |
| 09 | IDP-06-035 | P0 | Open | Explicit reviewed action; no autonomous execution |
| 09 | IDP-06-036 | P0 | Open | Per-request tool cap and timeout |
| 09 | IDP-06-037 | P0 | Open | Retrieved documentation cannot grant tools |
| 09 | IDP-06-038 | P2 | Open | Actual manifest dependencies only |
| 10 | IDP-12-061 | P0 | Open | Restart/replica continuation supported |
| 10 | IDP-12-062 | P1 | Open | Approved key, content type and size limits |
| 10 | IDP-12-063 | P1 | Open | Scoped expiring URL and provider policy |
| 10 | IDP-12-064 | P1 | Open | Object-level read and short-lived link |
| 10 | IDP-12-065 | P1 | Open | Validated fields and expected version |
| 10 | IDP-12-066 | P1 | Open | Tenant/domain bytes and object count tracked |
| 10 | IDP-12-067 | P0 | Open | Concurrent uploads cannot exceed reservation |
| 10 | IDP-12-068 | P1 | Open | Failed upload releases reserved capacity |
| 10 | IDP-12-070 | P1 | Open | Exact key and version with reason |
| 10 | IDP-12-071 | P0 | Open | Legal hold and retention rechecked |
| 10 | IDP-12-072 | P1 | Open | Version drift aborts destructive action |
| 10 | IDP-12-073 | P1 | Open | Provider response and object absence verified |
| 10 | IDP-12-079 | P1 | Open | Timeout, missing object, changed version and denial |
| 10 | IDP-12-080 | P1 | Open | Atomic reservations and rollback |
| 10 | IDP-12-081 | P0 | Open | Provider delete not called |
| 11 | IDP-01-006 | P0 | Verification pending | Reload restores selected template and completed steps |
| 11 | IDP-01-011 | P0 | Closed | Tenant and deployment dependencies listed |
| 11 | IDP-01-012 | P0 | Closed | CAS and audit; active deployments block archival |
| 11 | IDP-01-013 | P0 | Closed | Archived record can restore without ID reuse |
| 11 | IDP-01-014 | P0 | Closed | Exact current owner and new owner captured |
| 11 | IDP-01-015 | P0 | Closed | Requester cannot approve transfer |
| 11 | IDP-01-016 | P0 | Closed | Immutable template reference stored |
| 11 | IDP-01-017 | P0 | Closed | Package IDs validated against catalog |
| 11 | IDP-01-018 | P0 | Closed | Incompatible combinations rejected with reasons |
| 11 | IDP-01-019 | P0 | Verification pending | File counts, packages and commands visible |
| 11 | IDP-01-020 | P0 | Closed | Exact generated plan digest reused |
| 11 | IDP-01-022 | P0 | Closed | Host-configured target selected, no arbitrary URL |
| 11 | IDP-01-030 | P0 | Closed | Failed provisioning leaves explicit recovery plan |
| 11 | IDP-01-031 | P0 | Verification pending | UI distinguishes pending, running, failed, complete |
| 11 | IDP-01-032 | P0 | Verification pending | Sanitized error and next action visible |
| 12 | IDP-01-033 | P1 | Open | Commands generated from selected profile |
| 12 | IDP-01-034 | P0 | Open | Authenticated health evidence tied to scope |
| 12 | IDP-01-035 | P0 | Open | Stale health is unknown, not healthy |
| 12 | IDP-01-038 | P0 | Open | Navigation preserves exact application scope |
| 12 | IDP-01-039 | P2 | Open | Direct dependencies from canonical manifests |
| 12 | IDP-01-040 | P2 | Open | Stage duration and outcome emitted without secrets |
| 12 | IDP-01-041 | P0 | Open | Keyboard completes each review step |
| 12 | IDP-01-042 | P0 | Open | No blank or misleading success states |
| 12 | IDP-01-044 | P0 | Open | Single app and operation record |
| 12 | IDP-01-045 | P0 | Open | Reconciliation prevents duplicate side effect |
| 12 | IDP-01-046 | P0 | Open | Successful previous stages not repeated |
| 12 | IDP-01-047 | P0 | Open | Create through mock deploy and runtime connection succeeds |
| 12 | IDP-01-048 | P0 | Open | Viewer and foreign project cannot mutate |
| 12 | IDP-01-049 | P0 | Open | Clean checkout follows documented workflow |
| 12 | IDP-02-008 | P0 | Verification pending | Draft and source commit or rollback together |
| 13 | IDP-02-011 | P0 | Verification pending | Mismatch prevents download |
| 13 | IDP-02-012 | P0 | Verification pending | No silent regenerated replacement |
| 13 | IDP-02-013 | P0 | Verification pending | Owner exists as team, not free-form string |
| 13 | IDP-02-015 | P0 | Open | Trusted repository identifier tied to component |
| 13 | IDP-02-016 | P0 | Open | Independent owner confirms repository link |
| 13 | IDP-02-017 | P0 | Open | Exact repository commit is recorded |
| 13 | IDP-02-018 | P0 | Open | Release points to verified artifact digest |
| 13 | IDP-02-019 | P0 | Open | Unsigned and signed states differentiated |
| 13 | IDP-02-020 | P0 | Verification pending | Invalid version and excessive version segments rejected |
| 13 | IDP-02-021 | P0 | Open | Draft/stable/prerelease labels consistent |
| 13 | IDP-02-022 | P0 | Open | Unauthorized actor cannot see private draft |
| 13 | IDP-02-023 | P0 | Open | Required ownership and artifact checks shown |
| 13 | IDP-02-024 | P0 | Open | Draft returned or rejected with audit |
| 13 | IDP-02-025 | P1 | Open | Previous published version remains queryable |
| 13 | IDP-02-026 | P1 | Open | Consumers see replacement version |
| 14 | IDP-02-027 | P0 | Open | Active references block unsafe archive |
| 14 | IDP-02-028 | P0 | Verification pending | Publish/archive records retained |
| 14 | IDP-02-029 | P1 | Verification pending | Bounded timeline by cursor |
| 14 | IDP-02-030 | P1 | Verification pending | Filter name, team, kind, status, version |
| 14 | IDP-02-034 | P1 | Verification pending | Consumers of a component discoverable |
| 14 | IDP-02-035 | P1 | Verification pending | Missing or archived dependencies indicated |
| 14 | IDP-02-036 | P0 | Open | Host-owned credential and exact ref |
| 14 | IDP-02-037 | P2 | Open | Known license displayed; unknown preserved |
| 14 | IDP-02-039 | P1 | Open | Team membership scoped and auditable |
| 14 | IDP-02-040 | P0 | Open | Canonical profiles rather than arbitrary text |
| 14 | IDP-02-042 | P0 | Verification pending | Tampered stored plan rejected |
| 14 | IDP-02-043 | P0 | Verification pending | Stored source remains byte-identical |
| 14 | IDP-02-044 | P0 | Open | Only one revision transition succeeds |
| 14 | IDP-02-045 | P0 | Open | Same principal cannot bypass approval |
| 14 | IDP-02-047 | P0 | Open | Editor registers and separate operator publishes |
| 15 | IDP-02-048 | P0 | Open | Ownership, version and provenance fields explained |
| 15 | IDP-03-008 | P0 | Verification pending | Only name, region, state and revision exposed |
| 15 | IDP-03-009 | P0 | Verification pending | Expected revision and audit enforced |
| 15 | IDP-03-011 | P0 | Verification pending | Clearly labeled mock status and action |
| 15 | IDP-03-012 | P0 | Verification pending | Exact host bindings and typed response validation remain |
| 15 | IDP-03-013 | P0 | Verification pending | Fixture survives restart without live services |
| 15 | IDP-03-017 | P0 | Verification pending | Host-configured project/tenant/environment mappings |
| 15 | IDP-03-018 | P0 | Verification pending | Mismatched target rejected |
| 15 | IDP-03-019 | P0 | Verification pending | Timeout returns recoverable unknown state |
| 15 | IDP-03-020 | P0 | Verification pending | Inspect actual state before retry |
| 15 | IDP-03-029 | P1 | Open | Draft and runtime status separate |
| 15 | IDP-03-034 | P0 | Open | Host-bound realm read and scope validation |
| 15 | IDP-03-035 | P0 | Open | Authorized create/update/revoke with audit |
| 15 | IDP-03-036 | P0 | Open | Existing validation prevents unsafe redirects |
| 15 | IDP-03-037 | P0 | Open | Runtime memberships managed through canonical service |
| 16 | IDP-03-038 | P0 | Open | Authenticated route/policy state displayed |
| 16 | IDP-03-039 | P0 | Open | No live traffic mutation during preview |
| 16 | IDP-03-040 | P0 | Open | Exact reviewed revision before activation |
| 16 | IDP-03-041 | P0 | Open | Prior accepted revision restored with audit |
| 16 | IDP-03-042 | P1 | Open | Redacted bounded route metrics |
| 16 | IDP-03-043 | P0 | Open | Existing offboarding workflow visible |
| 16 | IDP-03-044 | P0 | Open | Independent approver and legal hold enforced |
| 16 | IDP-03-045 | P0 | Verification pending | Same request does not duplicate profile |
| 16 | IDP-03-046 | P0 | Open | Different settings conflict |
| 16 | IDP-03-047 | P0 | Open | All restricted operations denied |
| 16 | IDP-03-048 | P0 | Verification pending | Scope and viewer denial |
| 16 | IDP-03-049 | P0 | Open | Create draft, provision fixture, suspend/reactivate |
| 16 | IDP-03-050 | P0 | Open | No draft or fixture claimed live |
| 16 | IDP-04-013 | P0 | Closed | Signature, issuer, audience, nonce and expiry checked |
| 16 | IDP-04-014 | P0 | Open | Trusted issuer endpoints pinned |
| 17 | IDP-04-015 | P0 | Open | Callback nonce matches initial request |
| 17 | IDP-04-016 | P0 | Open | Bounded cache and key rotation |
| 17 | IDP-04-017 | P0 | Open | Unsupported algorithm/key rejected |
| 17 | IDP-04-018 | P0 | Open | Mismatch rejects login |
| 17 | IDP-04-019 | P0 | Open | Reuse detection and encrypted storage |
| 17 | IDP-04-020 | P0 | Open | Idle renewal cannot extend absolute limit |
| 17 | IDP-04-021 | P0 | Open | Local revoke and trusted end-session endpoint |
| 17 | IDP-04-022 | P0 | Open | All matching sessions revoked |
| 17 | IDP-04-023 | P0 | Open | Login failure/success and revoke sanitized |
| 17 | IDP-04-038 | P0 | Open | Machine identity separated from users |
| 17 | IDP-04-039 | P0 | Open | Old key revoked and new secret one-time |
| 17 | IDP-04-040 | P0 | Open | Redacted metadata and expiry |
| 17 | IDP-04-041 | P0 | Open | Target verifies revoked credentials |
| 17 | IDP-04-042 | P0 | Open | Time-bound approval and audit |
| 17 | IDP-04-043 | P0 | Open | Fresh verified authentication required |
| 18 | IDP-04-044 | P1 | Open | Scoped membership and grant evidence |
| 18 | IDP-04-045 | P0 | Open | Invite, revoke, assign and transfer controls |
| 18 | IDP-04-047 | P0 | Open | Exactly one valid acceptance |
| 18 | IDP-04-048 | P0 | Open | Rotated session cannot be replayed |
| 18 | IDP-04-049 | P0 | Open | Fail closed and show recoverable error |
| 18 | IDP-04-050 | P0 | Open | Owner invites, member scopes and revoke tested |
| 18 | IDP-05-009 | P0 | Closed | Secure config validated before remote bind |
| 18 | IDP-05-010 | P0 | Open | Console services depend on durable contracts |
| 18 | IDP-05-011 | P0 | Open | Project, tenant, grant and release transactions supported |
| 18 | IDP-05-012 | P0 | Open | Applied migrations tracked atomically |
| 18 | IDP-05-013 | P0 | Open | Existing local data preserved or documented |
| 18 | IDP-05-014 | P0 | Open | No lost update under independent connections |
| 18 | IDP-05-015 | P0 | Open | Shared limit across replicas |
| 18 | IDP-05-016 | P0 | Open | SQLite and production adapter same semantics |
| 18 | IDP-05-017 | P0 | Open | Old records readable during rotation |
| 19 | IDP-05-018 | P0 | Closed | Records re-encrypted with audit, no token logs |
| 19 | IDP-05-019 | P0 | Closed | Bounded expiry deletion without active loss |
| 19 | IDP-05-020 | P0 | Verification pending | Secure, HttpOnly, appropriate SameSite |
| 19 | IDP-05-021 | P0 | Closed | Configured scheme/host/path trusted |
| 19 | IDP-05-022 | P0 | Verification pending | Forwarded headers only from configured ingress |
| 19 | IDP-05-023 | P0 | Verification pending | Per-session unpredictable token |
| 19 | IDP-05-024 | P0 | Verification pending | Missing/mismatched token rejected |
| 19 | IDP-05-025 | P0 | Closed | Cross-site requests fail closed |
| 19 | IDP-05-026 | P0 | Closed | No arbitrary script or frame loading |
| 19 | IDP-05-027 | P0 | Closed | No wildcard credentialed origin |
| 19 | IDP-05-028 | P0 | Verification pending | Slow client cannot monopolize connection |
| 19 | IDP-05-029 | P0 | Verification pending | Inflight requests drain; unhealthy replica not ready |
| 19 | IDP-05-030 | P0 | Verification pending | No sensitive data or provider secrets |
| 19 | IDP-05-031 | P0 | Verification pending | Database and key configuration verified |
| 19 | IDP-05-032 | P0 | Closed | Correlation ID and redacted status |
| 20 | IDP-05-033 | P0 | Open | Request and provider spans with bounded attributes |
| 20 | IDP-05-034 | P0 | Open | Append-only evidence sink and failure handling |
| 20 | IDP-05-035 | P0 | Open | Failure, retry and duplicate event tested |
| 20 | IDP-05-036 | P0 | Open | Consistent database snapshot with checksum |
| 20 | IDP-05-037 | P0 | Open | Snapshot integrity and migration compatibility checked |
| 20 | IDP-05-038 | P0 | Open | Bounded policy and encrypted destination |
| 20 | IDP-05-039 | P0 | Open | Recovery and verification steps documented |
| 20 | IDP-05-040 | P0 | Open | TLS ingress, secret refs and health probes |
| 20 | IDP-05-041 | P0 | Open | Only approved ingress and database egress |
| 20 | IDP-05-042 | P0 | Open | Read-only filesystem and restricted capabilities |
| 20 | IDP-05-043 | P0 | Open | CPU and memory budgets configured |
| 20 | IDP-05-044 | P0 | Open | Explicit availability baseline |
| 20 | IDP-05-045 | P0 | Open | No public bind before all P0 controls pass |
| 20 | IDP-05-046 | P0 | Open | Login on one instance, access on another |
| 20 | IDP-05-047 | P0 | Open | All replicas deny revoked session |
| 21 | IDP-05-048 | P0 | Verification pending | Combined requests enforce one limit |
| 21 | IDP-05-049 | P0 | Verification pending | Restored data and access policy verified |
| 21 | IDP-05-050 | P0 | Verification pending | Two app instances, durable DB and mocked IdP |
| 21 | IDP-05-051 | P0 | Verification pending | Bounded memory and latency reported |
| 21 | IDP-05-052 | P0 | Verification pending | Trust boundaries and mitigations documented |
| 21 | IDP-06-015 | P0 | Closed | Standard tar extracts all expected paths |
| 21 | IDP-06-016 | P0 | Closed | Extracted file hashes match manifest |
| 21 | IDP-06-017 | P0 | Closed | Oversized and reserved paths rejected |
| 21 | IDP-06-026 | P0 | Verification pending | Frozen lockfile build in fixture |
| 21 | IDP-06-027 | P0 | Verification pending | Clean extraction and test pass |
| 21 | IDP-06-028 | P0 | Verification pending | Clean extraction and production build pass |
| 21 | IDP-06-029 | P0 | Verification pending | API/UI and tests pass |
| 21 | IDP-06-030 | P0 | Verification pending | Typecheck and platform smoke test |
| 21 | IDP-06-034 | P2 | Verification pending | Scoped feedback with bounded text |
| 21 | IDP-06-039 | P1 | Verification pending | Example typechecks against current declarations |
| 22 | IDP-06-040 | P2 | Verification pending | Deterministic interactive sample |
| 22 | IDP-06-041 | P2 | Verification pending | Invalid, async and nested examples |
| 22 | IDP-06-042 | P2 | Verification pending | Loading, empty, error, disabled, focus states |
| 22 | IDP-06-043 | P2 | Open | Web/native boundaries clearly labeled |
| 22 | IDP-06-044 | P2 | Verification pending | Versioned shared tokens and icon preview |
| 22 | IDP-06-045 | P2 | Open | Unsafe keys and invalid placeholders denied |
| 22 | IDP-06-046 | P2 | Open | Keyboard editing and error announcement |
| 22 | IDP-06-047 | P2 | Open | No horizontal overflow in primary flows |
| 22 | IDP-06-048 | P0 | Open | Browser receives archive with expected digest |
| 22 | IDP-06-049 | P0 | Open | Review, version, validate and publish steps |
| 22 | IDP-07-006 | P1 | Verification pending | Saved dashboards and broader trends missing |
| 22 | IDP-07-009 | P1 | Open | Generated application sends canonical events |
| 22 | IDP-07-015 | P1 | Open | Freshness and last accepted event shown |
| 22 | IDP-07-019 | P1 | Open | UTC boundaries and max range enforced |
| 22 | IDP-07-023 | P1 | Open | Cohort window and missing periods explained |
| 23 | IDP-07-024 | P1 | Verification pending | Conversion and drop-off from canonical report |
| 23 | IDP-07-025 | P1 | Verification pending | Scoped segment and bounded cardinality |
| 23 | IDP-07-027 | P1 | Verification pending | Canonical billing aggregate, no double-counting |
| 23 | IDP-07-028 | P2 | Verification pending | Scope and window in cache key |
| 23 | IDP-07-029 | P1 | Verification pending | Timeout and bounded execution |
| 23 | IDP-07-030 | P1 | Verification pending | No unauthorized raw subject data |
| 23 | IDP-07-031 | P1 | Verification pending | Authorized projected values and timestamp |
| 23 | IDP-07-032 | P1 | Verification pending | Registered report types only |
| 23 | IDP-07-033 | P1 | Verification pending | Generated snapshot and delivery evidence |
| 23 | IDP-07-034 | P1 | Verification pending | Existing idempotency and retry policy reused |
| 23 | IDP-07-035 | P1 | Verification pending | Sample size and limitations shown |
| 23 | IDP-07-036 | P1 | Verification pending | Unknown variant and duplicate exposure denied |
| 23 | IDP-07-037 | P1 | Verification pending | Scoped, aggregate evidence |
| 23 | IDP-07-038 | P1 | Verification pending | Draft, launch, pause, archive transitions |
| 23 | IDP-07-039 | P1 | Verification pending | Eligibility and limits via canonical growth logic |
| 24 | IDP-07-040 | P1 | Open | Duplicate identity and excessive redemption denied |
| 24 | IDP-07-041 | P1 | Open | Redemption and conversion summaries |
| 24 | IDP-07-042 | P2 | Open | Explicit source/medium and attribution window |
| 24 | IDP-07-043 | P2 | Open | Known event sequence yields expected attribution |
| 24 | IDP-07-044 | P1 | Open | Viewer read, operator action, foreign tenant denial |
| 24 | IDP-07-045 | P1 | Open | Deterministic bucket boundaries |
| 24 | IDP-07-046 | P1 | Open | Bounded results and safe degradation |
| 24 | IDP-07-048 | P1 | Open | Seed events, save dashboard, run funnel and experiment |
| 24 | IDP-07-049 | P1 | Open | Consent, deletion, retention and reporting caveats |
| 24 | IDP-08-010 | P1 | Verification pending | Explicit per-document schema and compatibility checks |
| 24 | IDP-08-014 | P1 | Open | Invalid field type shows precise validation error |
| 24 | IDP-08-016 | P1 | Open | Scoped diffs and no secret exposure |
| 24 | IDP-08-017 | P1 | Open | Separate target revision and approval |
| 24 | IDP-08-018 | P1 | Open | Stale source/target returns conflict |
| 24 | IDP-08-019 | P1 | Open | UTC time and exact approved digest |
| 25 | IDP-08-020 | P1 | Verification pending | Restart preserves pending publish |
| 25 | IDP-08-021 | P1 | Verification pending | Only authorized pending request cancelled |
| 25 | IDP-08-022 | P1 | Verification pending | Revoked approval or drift prevents publish |
| 25 | IDP-08-024 | P1 | Verification pending | Supported operators and attributes validated |
| 25 | IDP-08-027 | P1 | Verification pending | Canonical Miner cohort reference validated |
| 25 | IDP-08-028 | P1 | Verification pending | Step percentages and time windows defined |
| 25 | IDP-08-029 | P1 | Verification pending | Expected revision and lease enforced |
| 25 | IDP-08-030 | P1 | Verification pending | Future stages stop immediately |
| 25 | IDP-08-031 | P0 | Verification pending | Authorized urgent disable and audit |
| 25 | IDP-08-032 | P1 | Verification pending | Prior safe revision restored |
| 25 | IDP-08-033 | P1 | Verification pending | Schema compatibility and current revision checked |
| 25 | IDP-08-034 | P1 | Verification pending | Referenced flag cannot silently disappear |
| 25 | IDP-08-037 | P1 | Verification pending | Canonical event emitted once per revision |
| 25 | IDP-08-039 | P1 | Verification pending | Actor, scope, digest and timestamp visible |
| 25 | IDP-08-043 | P0 | Verification pending | No publication after revoke |
| 26 | IDP-08-046 | P0 | Verification pending | Safe state and explicit failure |
| 26 | IDP-08-047 | P1 | Verification pending | Draft, approve, schedule, halt and restore |
| 26 | IDP-08-048 | P1 | Verification pending | Approval, rollout and emergency steps |
| 26 | IDP-09-007 | P1 | Needs enhancement | Bounded cloud discovery and real credentials missing |
| 26 | IDP-09-008 | P1 | Verification pending | Host-bound redacted observation exists |
| 26 | IDP-09-009 | P1 | Verification pending | Project/environment/workload exact match |
| 26 | IDP-09-010 | P1 | Partial | Immutable source and image refs |
| 26 | IDP-09-011 | P1 | Verification pending | Mutable tags rejected for production |
| 26 | IDP-09-012 | P1 | Partial | Resource, config, quota and dependency checks |
| 26 | IDP-09-013 | P1 | Verification pending | OpenTofu plan summary without secrets |
| 26 | IDP-09-014 | P1 | Verification pending | Plan digest and independent reviewer recorded |
| 26 | IDP-09-015 | P1 | Verification pending | Explicit host command allowlist and timeout |
| 26 | IDP-09-016 | P1 | Verification pending | Stale plan cannot execute |
| 26 | IDP-09-030 | P1 | Verification pending | Names and paths only, no secret values |
| 26 | IDP-09-031 | P1 | Verification pending | Exact reference revision and scope checked |
| 27 | IDP-09-032 | P1 | Open | Host-bound provider action |
| 27 | IDP-09-033 | P1 | Open | Success, stale revision and failure outcomes |
| 27 | IDP-09-034 | P1 | Open | Timestamp and version metadata, never values |
| 27 | IDP-09-035 | P1 | Open | Actor and reference access evaluated |
| 27 | IDP-09-036 | P1 | Open | Unavailable provider not healthy |
| 27 | IDP-09-037 | P1 | Open | Redacted bounded filters and pagination |
| 27 | IDP-09-038 | P1 | Open | Cross-tenant trace denied |
| 27 | IDP-09-039 | P1 | Open | Fixed metrics and bounded time windows |
| 27 | IDP-09-040 | P1 | Open | Explicit threshold and measurement source |
| 27 | IDP-09-041 | P1 | Open | Deployments and alerts correlated |
| 27 | IDP-09-042 | P1 | Open | Deterministic degraded-service events |
| 27 | IDP-09-043 | P2 | Open | Assumptions and unknowns labeled |
| 27 | IDP-09-045 | P0 | Open | Raw values absent from UI/logs |
| 27 | IDP-09-047 | P1 | Open | Reviewed release to mock deployment and rollback |
| 27 | IDP-09-048 | P1 | Open | Provision, rotate, recover and audit steps |
| 28 | IDP-10-011 | P1 | Verification pending | Status controls delivered; current-head evidence needed |
| 28 | IDP-10-021 | P1 | Open | Artifact, release and exact commit bound |
| 28 | IDP-10-022 | P1 | Open | Bounded authenticated repository queries |
| 28 | IDP-10-023 | P1 | Open | Sanitized failure summary without secrets |
| 28 | IDP-10-024 | P1 | Open | No arbitrary workflow execution |
| 28 | IDP-10-025 | P1 | Open | Required checks and observed status |
| 28 | IDP-10-026 | P1 | Open | Severity and rule mapped across supported scanners |
| 28 | IDP-10-027 | P1 | Open | Package, advisory, version and remediation |
| 28 | IDP-10-028 | P0 | Open | Never render discovered secret |
| 28 | IDP-10-029 | P1 | Open | Image digest and vulnerability evidence |
| 28 | IDP-10-030 | P1 | Open | Resource, rule and severity |
| 28 | IDP-10-031 | P1 | Open | Redacted endpoint and finding category |
| 28 | IDP-10-032 | P1 | Open | Scoped owner and due date |
| 28 | IDP-10-033 | P1 | Open | Finding status separate from verified fix |
| 28 | IDP-10-034 | P1 | Open | Time-limited approval and reason |
| 29 | IDP-10-035 | P1 | Open | Expired exception fails policy |
| 29 | IDP-10-036 | P1 | Open | Evidence-linked control coverage |
| 29 | IDP-10-038 | P1 | Open | Failed and skipped tests separate |
| 29 | IDP-10-041 | P1 | Open | Automated checks and manual review evidence |
| 29 | IDP-10-042 | P2 | Open | Known versions and unknown status |
| 29 | IDP-10-044 | P1 | Open | Filter project, release, environment and date |
| 29 | IDP-10-046 | P1 | Open | Unknown not successful |
| 29 | IDP-10-048 | P1 | Open | Green, failed, missing and stale scenarios |
| 29 | IDP-10-049 | P1 | Open | All required current-head gates listed |
| 29 | IDP-10-050 | P0 | Open | Preserve gate and retry supported artifact path |
| 29 | IDP-10-052 | P1 | Open | No historical run used as current certification |
| 29 | IDP-11-001 | P1 | Needs enhancement | Canonical SAAS-146 CRUD delivered; full provider setup missing |
| 29 | IDP-11-017 | P1 | Open | New requests blocked after revoke |
| 29 | IDP-11-018 | P1 | Open | Affected integrations and dependencies listed |
| 29 | IDP-11-019 | P1 | Open | Restore prior validated revision |
| 30 | IDP-11-020 | P1 | Open | Fail-fast and bounded half-open probes |
| 30 | IDP-11-021 | P1 | Open | Safe capped retry/backoff config |
| 30 | IDP-11-022 | P1 | Open | Explicit compatible secondary provider |
| 30 | IDP-11-023 | P1 | Open | Primary outage routes only permitted actions |
| 30 | IDP-11-024 | P1 | Open | Sanitized request ID and outcome |
| 30 | IDP-11-025 | P1 | Open | Bounded metric windows |
| 30 | IDP-11-026 | P1 | Open | Provider quota and retry-after surfaced |
| 30 | IDP-11-029 | P1 | Open | Trusted allowlisted plugin and version |
| 30 | IDP-11-030 | P1 | Open | Canonical plugin lifecycle, no arbitrary code |
| 30 | IDP-11-031 | P1 | Open | Unsafe version combination denied |
| 30 | IDP-11-032 | P1 | Open | Actor and exact version retained |
| 30 | IDP-11-033 | P1 | Open | Scope, freshness and provider state |
| 30 | IDP-11-034 | P1 | Open | Authorized registered index only |
| 30 | IDP-11-035 | P1 | Open | Bounded status with retry and failure |
| 30 | IDP-11-036 | P1 | Open | Tenant filter and result limit enforced |
| 31 | IDP-11-037 | P1 | Open | Empty, stale and provider error states |
| 31 | IDP-11-038 | P1 | Open | Configured provider/model and availability |
| 31 | IDP-11-039 | P1 | Open | Token counts and scoped cost estimates |
| 31 | IDP-11-040 | P1 | Open | Existing budget policy and CAS |
| 31 | IDP-11-041 | P1 | Open | Conservative reconciliation and no false charge |
| 31 | IDP-11-042 | P1 | Open | Compatible model and approved budget |
| 31 | IDP-11-043 | P1 | Open | Canonical policy and explicit review |
| 31 | IDP-11-044 | P1 | Open | Foreign project/tenant denied |
| 31 | IDP-11-046 | P1 | Open | Subsequent actions blocked |
| 31 | IDP-11-047 | P1 | Open | Configure mock, activate, fail, recover, revoke |
| 31 | IDP-11-048 | P1 | Open | Version, secret refs, diagnostics and acceptance |
| 31 | IDP-12-005 | P1 | Verification pending | Plan creation delivered; full plan lifecycle missing |
| 31 | IDP-12-006 | P1 | Verification pending | Coupon creation delivered; lifecycle acceptance missing |
| 31 | IDP-12-007 | P1 | Open | Existing subscriptions retain agreed plan |
| 31 | IDP-12-008 | P1 | Open | Active subscriptions and mappings checked |
| 32 | IDP-12-009 | P1 | Open | Canonical features and effective date validated |
| 32 | IDP-12-010 | P1 | Open | Expiry and audit recorded |
| 32 | IDP-12-011 | P1 | Open | Amount, proration and expiry shown |
| 32 | IDP-12-012 | P1 | Open | Quote digest and expected state verified |
| 32 | IDP-12-013 | P1 | Open | Canonical legal transitions enforced |
| 32 | IDP-12-014 | P1 | Open | Verified provider event drives state |
| 32 | IDP-12-015 | P1 | Open | Tenant scope and redacted billing data |
| 32 | IDP-12-016 | P1 | Open | Provider mismatch visible |
| 32 | IDP-12-017 | P1 | Open | Amount, payment reference and approval validated |
| 32 | IDP-12-018 | P0 | Open | Duplicate request cannot double refund |
| 32 | IDP-12-019 | P0 | Open | Signed event and exact payment correlation |
| 32 | IDP-12-020 | P1 | Open | Window, unit and overage breakdown |
| 32 | IDP-12-021 | P1 | Open | Duplicate event counted once |
| 32 | IDP-12-022 | P1 | Open | Write denied or overage handled by policy |
| 32 | IDP-12-023 | P1 | Open | Pending/failed/recovered states distinguished |
| 33 | IDP-12-025 | P1 | Verification pending | SAAS-076 create/update/delete delivered |
| 33 | IDP-12-026 | P1 | Verification pending | Canonical rendering with fixture variables |
| 33 | IDP-12-027 | P1 | Open | Published revision immutable |
| 33 | IDP-12-028 | P1 | Open | Host references and approved channel types |
| 33 | IDP-12-029 | P1 | Open | Exact revision and independent review |
| 33 | IDP-12-030 | P1 | Open | Existing preferences capability scoped |
| 33 | IDP-12-031 | P1 | Open | Redacted receipt and retry status |
| 33 | IDP-12-032 | P1 | Open | Registered handler and idempotency enforced |
| 33 | IDP-12-033 | P1 | Open | Bounded failed delivery inventory |
| 33 | IDP-12-034 | P1 | Open | Success, bounce and timeout scenarios |
| 33 | IDP-12-035 | P1 | Open | No duplicate recipient delivery |
| 33 | IDP-12-038 | P1 | Open | HTTPS endpoint allowlist and SSRF protection |
| 33 | IDP-12-039 | P1 | Open | One-time secret or host reference only |
| 33 | IDP-12-040 | P1 | Open | Registered event types validated |
| 33 | IDP-12-041 | P1 | Open | Future delivery blocked |
| 34 | IDP-12-042 | P1 | Open | Bounded sanitized metadata |
| 34 | IDP-12-043 | P1 | Open | Verified event ID and replay idempotency |
| 34 | IDP-12-044 | P0 | Open | Invalid signature denied |
| 34 | IDP-12-045 | P1 | Open | Same event cannot repeat side effect |
| 34 | IDP-12-047 | P1 | Verification pending | Schedule/reschedule/cancel code delivered |
| 34 | IDP-12-048 | P1 | Open | Approved workflow type and input schema |
| 34 | IDP-12-049 | P1 | Open | Exact definition and approval |
| 34 | IDP-12-050 | P1 | Verification pending | Canonical workflow engine and scoped actor |
| 34 | IDP-12-051 | P1 | Open | Steps, retry, failure and duration visible |
| 34 | IDP-12-052 | P1 | Open | Safe state transitions and lease handling |
| 34 | IDP-12-053 | P0 | Open | Completed steps not reexecuted |
| 34 | IDP-12-054 | P1 | Open | Independent authorized reviewer |
| 34 | IDP-12-055 | P1 | Open | Snapshot digest and scope checked |
| 34 | IDP-12-056 | P1 | Open | Approved destination references only |
| 34 | IDP-12-057 | P1 | Open | Create, reschedule, cancel and verify snapshot |
| 35 | IDP-12-069 | P1 | Verification pending | Bounded domain aggregates and freshness |
| 35 | IDP-12-074 | P0 | Open | Authorized hold/release and audit |
| 35 | IDP-12-075 | P1 | Open | Exact affected snapshot and scope |
| 35 | IDP-12-076 | P1 | Open | Reviewer separation and stale snapshot denial |
| 35 | IDP-12-077 | P1 | Open | Batch sequence and digest integrity |
| 35 | IDP-12-078 | P1 | Open | Resume without skipping or leaking records |
| 35 | IDP-12-082 | P1 | Open | More than 10,000 objects per domain |
| 35 | IDP-12-087 | P1 | Open | Tenant members only with scoped pagination |
| 35 | IDP-12-088 | P1 | Open | Canonical membership permissions |
| 35 | IDP-12-089 | P1 | Open | Own plan and billing status only |
| 35 | IDP-12-090 | P1 | Open | Quote and verified runtime action |
| 35 | IDP-12-091 | P1 | Open | Own tenant and authorized file only |
| 35 | IDP-12-092 | P1 | Open | Allowed metadata and no raw secrets |
| 35 | IDP-12-093 | P1 | Open | Own actions only and redacted metadata |
| 35 | IDP-12-094 | P1 | Open | Authorized assignee and revision |
| 36 | IDP-12-095 | P1 | Open | Tenant/actor scope and bounded content |
| 36 | IDP-12-096 | P1 | Open | Time windows and registered escalation action |
| 36 | IDP-12-097 | P1 | Open | Internal notes excluded |
| 36 | IDP-12-098 | P1 | Open | No individual private session leakage |
| 36 | IDP-12-099 | P1 | Open | Bounded counts and disconnect reasons |
| 36 | IDP-12-100 | P1 | Open | Scoped conflict metadata |
| 36 | IDP-12-101 | P1 | Open | Pending retries and failure counts |
| 36 | IDP-12-102 | P1 | Open | Idempotency and ordering evidence |
| 36 | IDP-12-103 | P1 | Open | Explicit review, no silent overwrite |
| 36 | IDP-12-104 | P1 | Open | Deterministic replay and conflict recovery |
| 36 | IDP-12-105 | P0 | Open | Operator and customer audiences cannot interchange |
| 36 | IDP-12-106 | P1 | Open | Foreign tenant reads and writes denied |
| 36 | IDP-12-107 | P1 | Open | Preferences, team, billing and support paths |
| 36 | IDP-12-108 | P1 | Open | Billing, delivery, workflow, storage and customer recovery |
| 36 | IDP-01-050 | P0 | External blocked | Staging app accessible with recorded deployment evidence |
| 37 | IDP-02-049 | P0 | External blocked | Authenticated provider returns matching commit and digest |
| 37 | IDP-03-051 | P0 | External blocked | Identity, gateway and database records independently confirmed |
| 37 | IDP-03-052 | P0 | External blocked | Active tokens and provider calls denied |
| 37 | IDP-04-051 | P0 | External blocked | Live provider conformance and logout evidence |
| 37 | IDP-05-053 | P0 | External blocked | Real certificate, proxy and cookie evidence |
| 37 | IDP-05-054 | P0 | External blocked | Replica recovery and integrity measured |
| 37 | IDP-05-055 | P0 | External blocked | Independent recovery evidence |
| 37 | IDP-07-050 | P0 | External blocked | Real app event arrives with matching scope |
| 37 | IDP-08-049 | P0 | External blocked | Real generated app consumes intended revision |
| 37 | IDP-09-049 | P0 | External blocked | Actual cloud resources and health evidence |
| 37 | IDP-09-050 | P0 | External blocked | Provider version and application reconciliation |
| 37 | IDP-09-051 | P0 | External blocked | Real scoped metrics, logs and traces |
| 37 | IDP-10-053 | P0 | External blocked | Independent trusted attestation validated |
| 37 | IDP-10-054 | P0 | External blocked | Measured environment acceptance recorded |
| 37 | IDP-11-049 | P0 | External blocked | Credentials and provider contract outcomes recorded |
| 38 | IDP-12-024 | P0 | External blocked | Live signed webhook and settlement evidence |
| 38 | IDP-12-036 | P0 | External blocked | Provider receipt and target recipient evidence |
| 38 | IDP-12-046 | P0 | External blocked | External receiver confirms signed delivery |
| 38 | IDP-12-083 | P0 | External blocked | Actual version, permission and quota evidence |
| 38 | IDP-12-109 | P0 | External blocked | Real membership, billing and support evidence |
| 38 | IDP-01-001 | P0 | Closed | Selected project restored and authorization checked |
| 38 | IDP-01-002 | P0 | Closed | Non-secret session preference restored without credentials |
| 38 | IDP-01-003 | P0 | Closed | Old credential cannot call new target |
| 38 | IDP-01-004 | P0 | Closed | All registered reads reachable in correct domain |
| 38 | IDP-01-005 | P0 | Closed | Canonical release record linked to existing project |
| 38 | IDP-02-001 | P0 | Closed | Independent integration suite passed at 3e8eb82 |
| 38 | IDP-02-002 | P0 | Closed | Wrong digest rejected before registration |
| 38 | IDP-02-003 | P0 | Closed | Duplicate version returns conflict |
| 38 | IDP-02-004 | P0 | Closed | Foreign project read denied |
| 38 | IDP-02-005 | P0 | Closed | Creator cannot publish own release |
| 39 | IDP-02-006 | P0 | Closed | Stale archive returns conflict |
| 39 | IDP-02-007 | P0 | Closed | Project action recorded |
| 39 | IDP-02-009 | P0 | Closed | Same plan produces identical archive |
| 39 | IDP-02-010 | P0 | Closed | Each source file has SHA-256 |
| 39 | IDP-02-014 | P0 | Closed | Service/library/app/tool kinds validated |
| 39 | IDP-02-031 | P2 | Closed | Pagination stable under concurrent inserts |
| 39 | IDP-02-032 | P1 | Closed | Existing component IDs resolved |
| 39 | IDP-02-033 | P1 | Closed | Invalid dependency cycle reported |
| 39 | IDP-02-038 | P2 | Closed | Unsafe schemes rejected |
| 39 | IDP-02-041 | P0 | Closed | Cross-project archive read denied |
| 39 | IDP-02-046 | P0 | Closed | No duplicates or unbounded load |
| 39 | IDP-03-001 | P0 | Closed | Foreign project creation denied |
| 39 | IDP-03-002 | P0 | Closed | Concurrent stale draft rejected |
| 39 | IDP-03-003 | P0 | Closed | Validated config pair downloadable |
| 39 | IDP-03-004 | P0 | Closed | Changed paths only; values not leaked |
| 40 | IDP-03-005 | P0 | Closed | Self-approval denied |
| 40 | IDP-03-006 | P0 | Closed | Target CAS and separate review enforced |
| 40 | IDP-03-007 | P0 | Closed | SDK creates logical profile via capability |
| 40 | IDP-03-010 | P0 | Closed | Non-fixture environment returns unavailable |
| 40 | IDP-04-001 | P0 | Closed | S256 and fixed token endpoint tested |
| 40 | IDP-04-002 | P0 | Closed | Wrong claims denied |
| 40 | IDP-04-003 | P0 | Closed | One-time credential disclosure |
| 40 | IDP-04-004 | P0 | Closed | Credential plaintext not listed |
| 40 | IDP-04-005 | P0 | Closed | Expired token denied |
| 40 | IDP-04-006 | P0 | Closed | Subsequent request denied |
| 40 | IDP-04-007 | P0 | Closed | Unassigned project denied |
| 40 | IDP-04-008 | P0 | Closed | Production denied to staging editor |
| 40 | IDP-04-009 | P0 | Closed | Preview does not grant or execute |
| 40 | IDP-04-010 | P0 | Closed | Tokens and verifiers encrypted at rest |
| 40 | IDP-04-011 | P0 | Closed | Same pending state cannot be taken twice |
| 41 | IDP-04-012 | P0 | Closed | Same key and scope required |
| 41 | IDP-05-001 | P0 | Closed | Non-loopback and invalid host denied |
| 41 | IDP-05-002 | P0 | Closed | Cross-origin session mutation denied |
| 41 | IDP-05-003 | P0 | Closed | Local request limit enforced |
| 41 | IDP-05-004 | P0 | Closed | Sensitive responses not cached |
| 41 | IDP-05-005 | P0 | Closed | Stable key decrypts correct scope only |
| 41 | IDP-05-006 | P0 | Closed | Plain session IDs absent from DB |
| 41 | IDP-05-007 | P0 | Closed | Database transaction removes one-time state |
| 41 | IDP-05-008 | P0 | Closed | Expired, revoked and wrong-key reads denied |
| 41 | IDP-06-001 | P0 | Closed | Console and MCP use same catalog |
| 41 | IDP-06-002 | P0 | Closed | Canonical files match requested profile |
| 41 | IDP-06-003 | P0 | Closed | Read-only allowlist denies apply_plan |
| 41 | IDP-06-004 | P0 | Closed | Traversal and conflicting paths denied |
| 41 | IDP-06-005 | P0 | Closed | Exact files and commands preserved |
| 41 | IDP-06-006 | P0 | Closed | Changed digest rejected |
| 42 | IDP-06-007 | P0 | Closed | Existing directory unchanged |
| 42 | IDP-06-008 | P0 | Closed | Installation result executed false |
| 42 | IDP-06-009 | P0 | Closed | No unrestricted proxy |
| 42 | IDP-06-010 | P0 | Closed | Bounded public sources and confirmation |
| 42 | IDP-06-011 | P0 | Closed | Contrast and token schema tested |
| 42 | IDP-06-012 | P0 | Closed | Placeholder and fallback audit available |
| 42 | IDP-06-013 | P0 | Closed | Canonical path validation reused |
| 42 | IDP-06-014 | P0 | Closed | Archive and file hashes present |
| 42 | IDP-07-001 | P1 | Closed | Existing browser report scenario passed |
| 42 | IDP-07-002 | P1 | Closed | Existing Miner report action returns ordered steps |
| 42 | IDP-07-003 | P1 | Closed | Canonical targeting service persists cohort |
| 42 | IDP-07-004 | P1 | Closed | Existing experiment fixture supports draft |
| 42 | IDP-07-005 | P1 | Closed | Canonical actions exposed in operator UI |
| 42 | IDP-08-001 | P1 | Closed | Canonical revision stored |
| 42 | IDP-08-002 | P1 | Closed | Existing browser diff available |
| 43 | IDP-08-003 | P1 | Closed | Draft becomes pending |
| 43 | IDP-08-004 | P1 | Closed | Self-approval denied |
| 43 | IDP-08-005 | P1 | Closed | Rejected revision not published |
| 43 | IDP-08-006 | P1 | Closed | Prior content restored as new revision |
| 43 | IDP-08-007 | P1 | Closed | Browser fixture verifies conditional read |
| 43 | IDP-08-008 | P1 | Closed | Private endpoint remains protected |
| 43 | IDP-08-009 | P1 | Closed | Existing Miner lifecycle tested |
| 43 | IDP-09-001 | P1 | Closed | Existing MCP infrastructure reference assets |
| 43 | IDP-09-002 | P1 | Closed | Host-bound controller fixture |
| 43 | IDP-09-003 | P0 | Closed | Exact reviewed proposal only |
| 43 | IDP-09-004 | P1 | Closed | Existing acceptance fixture |
| 43 | IDP-09-005 | P1 | Closed | Bounded observed evidence |
| 43 | IDP-09-006 | P1 | Closed | Existing mock controller paths |
| 43 | IDP-10-001 | P1 | Closed | Green baseline 68c3a29 recorded |
| 43 | IDP-10-002 | P1 | Closed | Green baseline evidence artifact |
| 44 | IDP-10-003 | P1 | Closed | Green baseline session scenario |
| 44 | IDP-10-004 | P1 | Closed | Green baseline generated app suite |
| 44 | IDP-10-005 | P1 | Closed | Green baseline fixture suite |
| 44 | IDP-10-006 | P1 | Closed | Green baseline fixture suite |
| 44 | IDP-10-007 | P1 | Closed | Green baseline fixture suite |
| 44 | IDP-10-008 | P1 | Closed | Green baseline benchmark evidence |
| 44 | IDP-10-009 | P1 | Closed | Mismatched evidence rejected |
| 44 | IDP-10-010 | P1 | Closed | Shared quality-contracts parser |
| 44 | IDP-10-051 | P1 | Closed | IDs, status, effort and HTML match |
| 44 | IDP-11-002 | P1 | Closed | Required host bindings listed |
| 44 | IDP-11-003 | P1 | Closed | Host reference syntax validated |
| 44 | IDP-11-004 | P1 | Closed | Explicit unverified state recorded |
| 44 | IDP-12-001 | P1 | Closed | Registry-driven authorization tests passed |
| 44 | IDP-12-002 | P1 | Closed | Canonical projected inventory |
| 44 | IDP-12-003 | P1 | Closed | Authorized revision-fenced mutation |
| 45 | IDP-12-004 | P1 | Closed | Stale quota mutation denied |
| 45 | IDP-12-037 | P0 | Closed | Existing scoped metadata projection |
| 45 | IDP-12-058 | P1 | Closed | S3-compatible bounded inventory code delivered |
| 45 | IDP-12-059 | P1 | Closed | Documents/reports/attachments/exports added |
| 45 | IDP-12-060 | P1 | Closed | 100-record cursor exports delivered |
| 45 | IDP-12-084 | P1 | Closed | Customer cannot reuse operator credentials |
| 45 | IDP-12-085 | P1 | Closed | Scope and stale update tested |
| 45 | IDP-12-086 | P1 | Closed | Idempotency and tenant isolation tested |
