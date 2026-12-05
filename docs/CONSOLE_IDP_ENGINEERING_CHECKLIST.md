# Saplings Console / IDP — engineering execution checklist

**Baseline:** 5 December 2026 · PR #61 · reviewed head `54f454d44353a6888a0ce9ae5b313a74ebb8f689`.

Canonical execution register for the [IDP roadmap](CONSOLE_IDP_ROADMAP.md) and the [25-milestone / 40-workstream control-plane tracker](CONSOLE_CONTROL_PLANE.md). The checklist decomposes their scope into individually actionable engineering and acceptance tasks. This is a planning decomposition, not an exhaustive line-by-line source audit. Baseline statuses are conservatively inferred from documented implementation and CI evidence, and must be corrected as each task is independently inspected.

## How to use this tracker

- Stable task IDs are permanent. Append new tasks using the next suffix in the workstream; do not renumber or delete historical IDs.
- Effort is an initial **person-hour estimate** for remaining engineering work on non-closed tasks; closed estimates are reference sizing only. It excludes waiting for credentials, review and cloud provisioning. Re-estimate after investigation; this is not a delivery commitment.
- P0 = security, correctness, launch gates or core developer golden path; P1 = core product/operational depth; P2 = optional improvements after core acceptance. External validation is P0 for production release, not a blocker for mock engineering.
- Closed = narrow task has historical passing evidence, not current-head production certification. Verification pending = implementation submitted, tests/acceptance still need confirmation. Partial = some implementation exists, missing scope remains. Needs enhancement = working baseline requires an explicit improvement. Open = proposed work not established. External blocked = only real-provider or staging/production acceptance remains dependency-gated; implement all related code and fixtures separately.
- Checkboxes are checked only for Closed tasks. Before closing, add exact implementation commit, test/CI run/attempt or reproducible evidence in the Evidence column. Append a dated history row with previous and new status, actor and evidence. Never use mock outcomes to certify live environments.
- Markdown is canonical. After every change run `node docs/generate-console-idp-checklist.mjs` and `node docs/generate-console-idp-checklist.mjs --check`; commit both files in the same PR. HTML is a read-only filterable projection, not a separate editable source.
- Each task has an acceptance result. A workstream closes only after its required P0/P1 tasks and original roadmap acceptance are satisfied. Keep the original milestone tracker aligned only when evidence supports closure.

## Baseline evidence and qualification

- [Green historical CI 68c3a29](https://github.com/snrakshith/saplings/actions/runs/47510683809): original browser, fixture and benchmark acceptance; later changes require fresh verification.
- [CI 3e8eb82](https://github.com/snrakshith/saplings/actions/runs/47515214375): build/test, browser acceptance and typecheck passed; formatting failed. Closed release sub-tasks are scoped to that historical passing test job, not a fully green release.
- [Latest reviewed CI](https://github.com/snrakshith/saplings/actions/runs/47516507069): required CI did not pass; DevSecOps, documentation and secret scan passed. New source archive, browser persistence and mock tenant lifecycle remain verification pending.
- Individual task evidence markers refer to the documented baseline/commit, not proof of every proposed acceptance assertion; review and replace with exact test reference at closure. Tasks whose baseline was not clear are deliberately open or partial, not asserted absent from all source.

## Current execution snapshot

- 668 tasks across 12 workstreams; 198 historically closed (including narrow local acceptance), 23 verification pending, 6 partial, 18 needs enhancement, 402 open, 21 external blocked.
- 2658 reference person-hours total; 2028 estimated person-hours on non-closed tasks, including 108 hours of live validation (external wait excluded).
- Priority distribution: 307 P0, 337 P1, 24 P2.
- Task-count progress and effort-weighted progress are execution indicators, not the 76/100 IDP assessment or a production-readiness percentage. The 95% and 100% goals require separate capability and release acceptance.

## Workstream index

| Workstream | Scope | Packages / owners | Original milestones | Tasks |
| --- | --- | --- | --- | ---: |
| IDP-01 | Golden path and project lifecycle | console, mcp, sdk, tenancy, infra | 1,3,4,6,7,16,21,22,23,24 | 50 |
| IDP-02 | Software catalog and release management | console, catalog, mcp, types, quality-contracts | 4,9,16,19,21,22,23 | 49 |
| IDP-03 | Runtime tenant lifecycle, Kingsman and Harbor | sdk, tenancy, kingsman, harbor, console | 2,4,5,6,11,15,21,23,24,25 | 52 |
| IDP-04 | Developer identity, teams and RBAC | kingsman, authorization, tenancy, security, console | 2,4,6,8,11,21,22,23 | 51 |
| IDP-05 | Secure shared hosting and reliability | console, security, infra, storage, observability | 2,5,9,11,19,21,22,23,24,25 | 55 |
| IDP-06 | Golden-path templates, MCP and developer tooling | mcp, cli, catalog, types, ui-core, murphi-ui, murph-appui, i18n, validations | 16,17,18,20,21,22,23,24 | 49 |
| IDP-07 | Product analytics, reporting, Miner and growth | miner, charts, reporting, growth, sdk, data-exchange | 14,19,21,22,23,24 | 50 |
| IDP-08 | Remote configuration, feature flags and experiments | remote-config, miner, sdk, kingsman, console | 3,6,14,16,21,22,23,24 | 49 |
| IDP-09 | Infrastructure, deployments, Infisical and observability | infra, adapters, harbor, security, observability | 7,8,9,19,21,22,23,24,25 | 51 |
| IDP-10 | Engineering scorecards, security, CI and acceptance | quality-contracts, quality-core, testing, backend-quality, frontend-quality, security, observability | 9,19,21,22,23,24,25 | 54 |
| IDP-11 | Adapter marketplace, plugins, search, AI and integration reliability | adapters, catalog, utils, plugins, search, ai, sdk | 8,10,14,19,20,21,23,24,25 | 49 |
| IDP-12 | SaaS operations, billing, communication, governance and customer portal | sdk, billing, entitlements, metering, notifications, webhooks, workflows, storage, governance, reporting, support, realtime, offline | 10,11,12,13,14,15,21,22,23,24,25 | 109 |

## Console-local simulation environment

The [fixture harness and external acceptance mapping](../console/fixtures/README.md) covers all 21 externally blocked rows with focused fixture implementations (new scenarios awaiting CI). Use `pnpm run test:console:fixtures` after building the workspace. Live status is unchanged; simulation code and acceptance results must not be confused.

## Suggested sequencing and dependencies

IDP-04/05 establish identity and secure persistence; IDP-06/02 establish immutable reviewed artifacts; IDP-03/09 establish scoped runtime and deployment contracts. IDP-01 connects those foundations. IDP-07/08/11/12 extend domain workflows through existing packages in parallel. IDP-10 verifies every workstream throughout, not only at the end. Live validation follows mock and current-head engineering acceptance. Do not expose shared hosting before ingress, OIDC, session, storage, CSRF and isolation requirements pass.

## IDP-01 — Golden path and project lifecycle

**Ownership:** console, mcp, sdk, tenancy, infra. **Original milestones:** 1,3,4,6,7,16,21,22,23,24. **Baseline references:** 68c3a29; 58e4516; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-01-001 | [x] | P0 | 2 | Closed | Centralize workspace project selection | Selected project restored and authorization checked | 68c3a29 / documented baseline |
| IDP-01-002 | [x] | P0 | 2 | Closed | Restore tenant and environment preferences | Non-secret session preference restored without credentials | 68c3a29 / documented baseline |
| IDP-01-003 | [x] | P0 | 2 | Closed | Clear runtime credentials on scope switch | Old credential cannot call new target | 68c3a29 / documented baseline |
| IDP-01-004 | [x] | P0 | 2 | Closed | Organize fixed operational navigation | All registered reads reachable in correct domain | 68c3a29 / documented baseline |
| IDP-01-005 | [x] | P0 | 2 | Closed | Create project-scoped release records | Canonical release record linked to existing project | 7ad5f23; CI 47521013804; tests/console-software-releases.test.mjs; console/fixtures/operations.test.mjs |
| IDP-01-006 | [ ] | P0 | 4 | Needs enhancement | Persist golden-path wizard state | Reload restores selected template and completed steps | 68c3a29; 58e4516; 54f454d |
| IDP-01-007 | [x] | P0 | 4 | Closed | Define application lifecycle state machine | Invalid stage transition returns conflict | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-007 passed (18/18 total, Node test runner with InputError shim); application state machine and revision fencing; HTTP/browser/live driver unverified |
| IDP-01-008 | [x] | P0 | 4 | Closed | Create durable application identity separate from release | App ID survives release version changes | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-008 passed (18/18 total, Node test runner with InputError shim); durable application key survives release changes and reopen; HTTP/browser/live driver unverified |
| IDP-01-009 | [x] | P0 | 4 | Closed | Add application owner binding | Only authorized team owns application | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-009 passed (18/18 total, Node test runner with InputError shim); existing project team ownership and authorization; HTTP/browser/live driver unverified |
| IDP-01-010 | [x] | P1 | 4 | Closed | Add application description and tags | Validated metadata searchable | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-010 passed (18/18 total, Node test runner with InputError shim); bounded validated descriptions and tags; HTTP/browser/live driver unverified |
| IDP-01-011 | [ ] | P0 | 4 | Open | Add project archive preview | Tenant and deployment dependencies listed | — |
| IDP-01-012 | [ ] | P0 | 4 | Open | Implement project archive transition | CAS and audit; active deployments block archival | — |
| IDP-01-013 | [ ] | P0 | 4 | Open | Add project restoration policy | Archived record can restore without ID reuse | — |
| IDP-01-014 | [ ] | P0 | 4 | Open | Add project ownership transfer request | Exact current owner and new owner captured | — |
| IDP-01-015 | [ ] | P0 | 4 | Open | Implement independent transfer approval | Requester cannot approve transfer | — |
| IDP-01-016 | [ ] | P0 | 4 | Open | Bind application to template version | Immutable template reference stored | — |
| IDP-01-017 | [ ] | P0 | 4 | Open | Persist selected capability set | Package IDs validated against catalog | — |
| IDP-01-018 | [ ] | P0 | 4 | Open | Validate capability compatibility | Incompatible combinations rejected with reasons | — |
| IDP-01-019 | [ ] | P0 | 4 | Open | Generate application review summary | File counts, packages and commands visible | — |
| IDP-01-020 | [ ] | P0 | 4 | Needs enhancement | Link reviewed source artifact to wizard | Exact generated plan digest reused | 68c3a29; 58e4516; 54f454d |
| IDP-01-021 | [x] | P0 | 4 | Closed | Bind tenant draft to application | Tenant association verified for selected project | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-021 passed (18/18 total, Node test runner with InputError shim); project-local tenant and published release binding; HTTP/browser/live driver unverified |
| IDP-01-022 | [ ] | P0 | 4 | Open | Bind infrastructure deployment target | Host-configured target selected, no arbitrary URL | — |
| IDP-01-023 | [x] | P0 | 4 | Closed | Define operation idempotency key | Repeat request returns same operation | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-023 passed (18/18 total, Node test runner with InputError shim); idempotent operation creation and mismatched request denial; HTTP/browser/live driver unverified |
| IDP-01-024 | [x] | P0 | 16 | Closed | Implement durable orchestration steps | Every stage stores status and evidence | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-024 passed (18/18 total, Node test runner with InputError shim); durable four-stage state and evidence across SQLite connections; host driver injection; HTTP/browser/live driver unverified |
| IDP-01-025 | [x] | P0 | 4 | Closed | Add orchestration lease and fencing | Concurrent worker cannot double execute | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-025 passed (18/18 total, Node test runner with InputError shim); overlapping workers acquire only one active lease; expired lease fences late commit; provider-side idempotency remains required; HTTP/browser/live driver unverified |
| IDP-01-026 | [x] | P0 | 4 | Closed | Add stage timeout policy | Timed-out operation stays recoverable | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-026 passed (18/18 total, Node test runner with InputError shim); timeout preserves unknown outcome and rejects late completion; HTTP/browser/live driver unverified |
| IDP-01-027 | [x] | P0 | 4 | Closed | Add retry classification | Permanent errors not retried | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-027 passed (18/18 total, Node test runner with InputError shim); permanent failure denies retry; HTTP/browser/live driver unverified |
| IDP-01-028 | [x] | P0 | 4 | Closed | Implement resume from failed stage | Completed side effects not duplicated | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-028 passed (18/18 total, Node test runner with InputError shim); reconciliation and retry resume at failed stage with stable key; HTTP/browser/live driver unverified |
| IDP-01-029 | [x] | P0 | 4 | Closed | Implement cancellation before irreversible stages | No new action after cancellation | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-029 passed (18/18 total, Node test runner with InputError shim); cancel before provisioning; deny cancellation after side-effect stages begin; HTTP/browser/live driver unverified |
| IDP-01-030 | [ ] | P0 | 4 | Open | Record compensating actions | Failed provisioning leaves explicit recovery plan | — |
| IDP-01-031 | [ ] | P0 | 4 | Open | Surface per-stage progress timeline | UI distinguishes pending, running, failed, complete | — |
| IDP-01-032 | [ ] | P0 | 4 | Open | Add stage-specific error summary | Sanitized error and next action visible | — |
| IDP-01-033 | [ ] | P1 | 4 | Open | Add developer handoff instructions | Commands generated from selected profile | — |
| IDP-01-034 | [ ] | P0 | 4 | Open | Record runtime connection verification | Authenticated health evidence tied to scope | — |
| IDP-01-035 | [ ] | P0 | 4 | Open | Add app health observation freshness | Stale health is unknown, not healthy | — |
| IDP-01-036 | [x] | P0 | 4 | Closed | Implement project application list paging | Stable cursor and project filter | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-036 passed (18/18 total, Node test runner with InputError shim); project-filtered cursor with 50-row page limit; HTTP/browser/live driver unverified |
| IDP-01-037 | [x] | P1 | 4 | Closed | Add application search by name/tag | Search bounded and tenant-safe | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-037 passed (18/18 total, Node test runner with InputError shim); bounded project-scoped name/tag search; HTTP/browser/live driver unverified |
| IDP-01-038 | [ ] | P0 | 4 | Open | Add release and environment deep links | Navigation preserves exact application scope | — |
| IDP-01-039 | [ ] | P2 | 4 | Open | Add application dependency summary | Direct dependencies from canonical manifests | — |
| IDP-01-040 | [ ] | P2 | 4 | Open | Add developer journey instrumentation | Stage duration and outcome emitted without secrets | — |
| IDP-01-041 | [ ] | P0 | 4 | Open | Add accessible wizard keyboard navigation | Keyboard completes each review step | — |
| IDP-01-042 | [ ] | P0 | 4 | Open | Add empty/loading/error/retry states | No blank or misleading success states | — |
| IDP-01-043 | [x] | P0 | 4 | Closed | Test application lifecycle state transitions | Invalid edges rejected independently | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-043 passed (18/18 total, Node test runner with InputError shim); independent invalid transition and stale revision test; HTTP/browser/live driver unverified |
| IDP-01-044 | [ ] | P0 | 4 | Open | Test concurrent duplicate creation | Single app and operation record | — |
| IDP-01-045 | [ ] | P0 | 4 | Open | Test crash after provider success | Reconciliation prevents duplicate side effect | — |
| IDP-01-046 | [ ] | P0 | 4 | Open | Test failed stage resume | Successful previous stages not repeated | — |
| IDP-01-047 | [ ] | P0 | 16 | Open | Add end-to-end golden-path browser journey | Create through mock deploy and runtime connection succeeds | — |
| IDP-01-048 | [ ] | P0 | 4 | Open | Add golden-path permission denial tests | Viewer and foreign project cannot mutate | — |
| IDP-01-049 | [ ] | P0 | 4 | Open | Add golden-path developer quickstart | Clean checkout follows documented workflow | — |
| IDP-01-050 | [ ] | P0 | 4 | External blocked | Verify golden path on real staging target | Staging app accessible with recorded deployment evidence | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-02 — Software catalog and release management

**Ownership:** console, catalog, mcp, types, quality-contracts. **Original milestones:** 4,9,16,19,21,22,23. **Baseline references:** 3e8eb82; bf56abe; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-02-001 | [x] | P0 | 2 | Closed | Add project-scoped software release draft | Independent integration suite passed at 3e8eb82 | 3e8eb82 |
| IDP-02-002 | [x] | P0 | 2 | Closed | Require exact canonical plan digest | Wrong digest rejected before registration | 3e8eb82 |
| IDP-02-003 | [x] | P0 | 2 | Closed | Prevent duplicate name and version | Duplicate version returns conflict | 3e8eb82 |
| IDP-02-004 | [x] | P0 | 2 | Closed | Fence release listing by project | Foreign project read denied | 3e8eb82 |
| IDP-02-005 | [x] | P0 | 2 | Closed | Enforce independent publication | Creator cannot publish own release | 3e8eb82 |
| IDP-02-006 | [x] | P0 | 2 | Closed | Fence archive by revision | Stale archive returns conflict | 3e8eb82 |
| IDP-02-007 | [x] | P0 | 2 | Closed | Record release mutation audit | Project action recorded | 3e8eb82 |
| IDP-02-008 | [ ] | P0 | 4 | Verification pending | Store exact reviewed plan transactionally | Draft and source commit or rollback together | f657bb8; transaction rollback and exact plan persistence test; fresh CI pending |
| IDP-02-009 | [x] | P0 | 4 | Closed | Generate deterministic source TAR | Same plan produces identical archive | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs (deterministic bytes) |
| IDP-02-010 | [x] | P0 | 2 | Closed | Generate per-file integrity manifest | Each source file has SHA-256 | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs (per-file digest) |
| IDP-02-011 | [ ] | P0 | 2 | Verification pending | Verify archive digest in browser | Mismatch prevents download | 3e8eb82; bf56abe; 54f454d |
| IDP-02-012 | [ ] | P0 | 2 | Verification pending | Reject legacy missing source | No silent regenerated replacement | f657bb8; legacy source denial and publish preflight test; fresh CI pending |
| IDP-02-013 | [ ] | P0 | 4 | Needs enhancement | Validate release owner metadata | Owner exists as team, not free-form string | 3e8eb82; bf56abe; 54f454d |
| IDP-02-014 | [x] | P0 | 4 | Closed | Add catalog component entity model | Service/library/app/tool kinds validated | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (four component kinds, uniqueness and project scope) |
| IDP-02-015 | [ ] | P0 | 4 | Open | Register source repository association | Trusted repository identifier tied to component | — |
| IDP-02-016 | [ ] | P0 | 4 | Open | Add repository association review | Independent owner confirms repository link | — |
| IDP-02-017 | [ ] | P0 | 4 | Open | Resolve source commit metadata | Exact repository commit is recorded | — |
| IDP-02-018 | [ ] | P0 | 4 | Open | Bind release to immutable artifact ID | Release points to verified artifact digest | — |
| IDP-02-019 | [ ] | P0 | 4 | Open | Add release provenance state | Unsigned and signed states differentiated | — |
| IDP-02-020 | [ ] | P0 | 4 | Verification pending | Validate version semantic rules | Invalid version and excessive version segments rejected | f657bb8; bounded semantic version validation and negative tests; fresh CI pending |
| IDP-02-021 | [ ] | P0 | 4 | Open | Implement release channel metadata | Draft/stable/prerelease labels consistent | — |
| IDP-02-022 | [ ] | P0 | 4 | Open | Add published release visibility policy | Unauthorized actor cannot see private draft | — |
| IDP-02-023 | [ ] | P0 | 4 | Open | Add publish preflight checklist | Required ownership and artifact checks shown | — |
| IDP-02-024 | [ ] | P0 | 4 | Open | Add release rejection and reason | Draft returned or rejected with audit | — |
| IDP-02-025 | [ ] | P1 | 4 | Open | Add release supersession relation | Previous published version remains queryable | — |
| IDP-02-026 | [ ] | P1 | 4 | Open | Add release deprecation notice | Consumers see replacement version | — |
| IDP-02-027 | [ ] | P0 | 4 | Open | Add archive dependency preflight | Active references block unsafe archive | — |
| IDP-02-028 | [ ] | P0 | 4 | Verification pending | Add immutable release event history | Publish/archive records retained | f657bb8; transactional revision event history and HTTP tests; fresh CI pending |
| IDP-02-029 | [ ] | P1 | 4 | Verification pending | Add release history pagination | Bounded timeline by cursor | f657bb8; bounded revision cursor and HTTP cursor tests; fresh CI pending |
| IDP-02-030 | [ ] | P1 | 4 | Partial | Add catalog search filters | Filter name, team, kind, status, version | 7e7a475; 3b60722; name/owner/kind/status filters implemented; verified team and version filter remain |
| IDP-02-031 | [x] | P2 | 4 | Closed | Add catalog stable sort | Pagination stable under concurrent inserts | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (snapshot-bounded insert-stable pagination) |
| IDP-02-032 | [x] | P1 | 4 | Closed | Add component dependency edges | Existing component IDs resolved | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (existing project-local target validation and revision fence) |
| IDP-02-033 | [x] | P1 | 4 | Closed | Add cycle detection | Invalid dependency cycle reported | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (recursive cycle denial and atomic rejection) |
| IDP-02-034 | [ ] | P1 | 4 | Verification pending | Add reverse dependency view | Consumers of a component discoverable | 7e7a475; 3b60722; catalog dependency API/UI and tests submitted; integrated browser/API acceptance not run (consumer view and reverse pagination) |
| IDP-02-035 | [ ] | P1 | 4 | Verification pending | Add dependency risk marker | Missing or archived dependencies indicated | 7e7a475; 3b60722; catalog dependency API/UI and tests submitted; integrated browser/API acceptance not run (archived risk tested in isolation; missing risk and UI verification remain) |
| IDP-02-036 | [ ] | P0 | 4 | Open | Add repository evidence refresh | Host-owned credential and exact ref | — |
| IDP-02-037 | [ ] | P2 | 4 | Open | Add license metadata projection | Known license displayed; unknown preserved | — |
| IDP-02-038 | [x] | P2 | 4 | Closed | Add component documentation link validation | Unsafe schemes rejected | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (HTTPS-only URL and credentials/control-character denial) |
| IDP-02-039 | [ ] | P1 | 4 | Open | Add catalog ownership summary | Team membership scoped and auditable | — |
| IDP-02-040 | [ ] | P0 | 4 | Open | Add catalog registration form selector | Canonical profiles rather than arbitrary text | — |
| IDP-02-041 | [x] | P0 | 4 | Closed | Add source download authorization tests | Cross-project archive read denied | 7ad5f23; CI 47521013804; tests/console-software-releases.test.mjs (cross-project archive denial) |
| IDP-02-042 | [ ] | P0 | 4 | Verification pending | Add source corruption regression | Tampered stored plan rejected | f657bb8; tampered stored plan regression test; fresh CI pending |
| IDP-02-043 | [ ] | P0 | 4 | Verification pending | Test release restart persistence | Stored source remains byte-identical | f657bb8; restart persistence and identical archive test; fresh CI pending |
| IDP-02-044 | [ ] | P0 | 4 | Open | Test concurrent duplicate publication | Only one revision transition succeeds | — |
| IDP-02-045 | [ ] | P0 | 4 | Open | Test release owner and reviewer separation | Same principal cannot bypass approval | — |
| IDP-02-046 | [x] | P0 | 4 | Closed | Test large catalog cursor traversal | No duplicates or unbounded load | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (103 records, 50/50/3 traversal, late insert and foreign project excluded) |
| IDP-02-047 | [ ] | P0 | 8 | Open | Add release publish/archive browser scenario | Editor registers and separate operator publishes | — |
| IDP-02-048 | [ ] | P0 | 4 | Open | Document component registration SOP | Ownership, version and provenance fields explained | — |
| IDP-02-049 | [ ] | P0 | 4 | External blocked | Verify real repository/artifact association | Authenticated provider returns matching commit and digest | Live required; fixture implemented (console/fixtures/external-acceptance.json) |

## IDP-03 — Runtime tenant lifecycle, Kingsman and Harbor

**Ownership:** sdk, tenancy, kingsman, harbor, console. **Original milestones:** 2,4,5,6,11,15,21,23,24,25. **Baseline references:** 68c3a29; 4c49772; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-03-001 | [x] | P0 | 2 | Closed | Create scoped tenant onboarding draft | Foreign project creation denied | 68c3a29 / documented baseline |
| IDP-03-002 | [x] | P0 | 2 | Closed | Save draft with revision fencing | Concurrent stale draft rejected | 68c3a29 / documented baseline |
| IDP-03-003 | [x] | P0 | 2 | Closed | Export native Kingsman and Harbor draft | Validated config pair downloadable | 68c3a29 / documented baseline |
| IDP-03-004 | [x] | P0 | 2 | Closed | Compare native environment drafts | Changed paths only; values not leaked | 68c3a29 / documented baseline |
| IDP-03-005 | [x] | P0 | 2 | Closed | Require independent platform approval | Self-approval denied | 68c3a29 / documented baseline |
| IDP-03-006 | [x] | P0 | 2 | Closed | Promote approved native source | Target CAS and separate review enforced | 68c3a29 / documented baseline |
| IDP-03-007 | [x] | P0 | 4 | Closed | Reuse SAAS-019 logical tenant provision | SDK creates logical profile via capability | 7ad5f23; CI 47521013804; tests/console-runtime-tenant.test.mjs; console/fixtures/operations.test.mjs |
| IDP-03-008 | [ ] | P0 | 4 | Verification pending | Add logical lifecycle status projection | Only name, region, state and revision exposed | 99da467; status field projection test; fresh CI pending |
| IDP-03-009 | [ ] | P0 | 4 | Verification pending | Add mock suspend/reactivate transitions | Expected revision and audit enforced | 68c3a29; 4c49772; 54f454d |
| IDP-03-010 | [x] | P0 | 2 | Closed | Deny mock staging and production | Non-fixture environment returns unavailable | 7ad5f23; CI 47521013804; tests/console-runtime-tenant.test.mjs; console/fixtures/harness.test.mjs |
| IDP-03-011 | [ ] | P0 | 4 | Verification pending | Add scoped runtime fixture UI | Clearly labeled mock status and action | 68c3a29; 4c49772; 54f454d |
| IDP-03-012 | [ ] | P0 | 4 | Partial | Add real runtime provider contract | Exact host bindings and typed response validation remain | 99da467; host-bound provider transport, exact response scope, typed status validation; live host wiring not qualified; fresh CI pending |
| IDP-03-013 | [ ] | P0 | 4 | Verification pending | Implement durable tenant fixture store | Fixture survives restart without live services | 99da467; SQLite-backed durable logical fixture with restart integration test; fresh CI pending |
| IDP-03-014 | [ ] | P0 | 4 | Open | Add fixture seed tenant scenarios | Empty, active, suspended and failure cases deterministic | — |
| IDP-03-015 | [ ] | P0 | 4 | Open | Add provisioning request identity | Persist operation key and input digest | — |
| IDP-03-016 | [ ] | P0 | 4 | Open | Add provisioning request audit | Actor, target and operation linked | — |
| IDP-03-017 | [ ] | P0 | 4 | Verification pending | Add runtime target registry | Host-configured project/tenant/environment mappings | 99da467; explicit bounded host target registry and duplicate/unbound target tests; fresh CI pending |
| IDP-03-018 | [ ] | P0 | 4 | Verification pending | Validate provider response scope | Mismatched target rejected | 99da467; response target comparison, strict metadata projection and malformed response tests; fresh CI pending |
| IDP-03-019 | [ ] | P0 | 4 | Verification pending | Add provider timeout handling | Timeout returns recoverable unknown state | 99da467; bounded AbortSignal timeout and unknown-outcome response; fresh CI pending |
| IDP-03-020 | [ ] | P0 | 4 | Verification pending | Add provisioning reconciliation | Inspect actual state before retry | 99da467; read-before-retry provisioning reconciliation and ambiguous write test; fresh CI pending |
| IDP-03-021 | [ ] | P0 | 4 | Open | Add failure compensation contract | Partial identity or config creation recoverable | — |
| IDP-03-022 | [ ] | P0 | 4 | Open | Add tenant activation readiness checks | Identity, entitlement and runtime checks explicit | — |
| IDP-03-023 | [ ] | P0 | 4 | Open | Wire runtime suspension to SDK middleware | Suspended tenant denied on all protected writes | — |
| IDP-03-024 | [ ] | P0 | 4 | Open | Fence sessions for suspended tenant | Existing tokens cannot bypass status | — |
| IDP-03-025 | [ ] | P0 | 4 | Open | Revoke or suspend tenant API keys | Runtime requests denied after suspension | — |
| IDP-03-026 | [ ] | P0 | 4 | Open | Apply tenant reactivation gate | Only intended tenant and valid prerequisites restored | — |
| IDP-03-027 | [ ] | P0 | 4 | Open | Add tenant lifecycle reason field | Bounded reason stored in audit | — |
| IDP-03-028 | [ ] | P1 | 4 | Open | Add tenant lifecycle history | Paged transition evidence | — |
| IDP-03-029 | [ ] | P1 | 4 | Open | Add runtime tenant directory summary | Draft and runtime status separate | — |
| IDP-03-030 | [ ] | P0 | 4 | Open | Add region selection validation | Host-supported regions only | — |
| IDP-03-031 | [ ] | P0 | 4 | Open | Add tenant quota defaults | Existing entitlements and metering initialized | — |
| IDP-03-032 | [ ] | P0 | 4 | Open | Add tenant owner membership bootstrap | Owner invitation scoped to tenant | — |
| IDP-03-033 | [ ] | P0 | 4 | Open | Add tenant setup idempotency | Repeated setup does not duplicate memberships | — |
| IDP-03-034 | [ ] | P0 | 4 | Open | Add Kingsman runtime realm status | Host-bound realm read and scope validation | — |
| IDP-03-035 | [ ] | P0 | 4 | Open | Add Kingsman client lifecycle controls | Authorized create/update/revoke with audit | — |
| IDP-03-036 | [ ] | P0 | 4 | Open | Add Kingsman redirect URI validation UI | Existing validation prevents unsafe redirects | — |
| IDP-03-037 | [ ] | P0 | 4 | Open | Add Kingsman membership administration | Runtime memberships managed through canonical service | — |
| IDP-03-038 | [ ] | P0 | 4 | Open | Add Harbor runtime route inventory | Authenticated route/policy state displayed | — |
| IDP-03-039 | [ ] | P0 | 4 | Open | Add Harbor policy dry run | No live traffic mutation during preview | — |
| IDP-03-040 | [ ] | P0 | 4 | Open | Add Harbor policy apply approval | Exact reviewed revision before activation | — |
| IDP-03-041 | [ ] | P0 | 4 | Open | Add Harbor rollback action | Prior accepted revision restored with audit | — |
| IDP-03-042 | [ ] | P1 | 4 | Open | Add Harbor traffic diagnostics | Redacted bounded route metrics | — |
| IDP-03-043 | [ ] | P0 | 4 | Open | Add tenant offboarding status workspace | Existing offboarding workflow visible | — |
| IDP-03-044 | [ ] | P0 | 4 | Open | Add offboarding approval controls | Independent approver and legal hold enforced | — |
| IDP-03-045 | [ ] | P0 | 4 | Verification pending | Test logical provisioning retry | Same request does not duplicate profile | 99da467; same-input repeat and durable restart test; fresh CI pending |
| IDP-03-046 | [ ] | P0 | 4 | Open | Test concurrent provision collision | Different settings conflict | — |
| IDP-03-047 | [ ] | P0 | 4 | Open | Test suspended-tenant access matrix | All restricted operations denied | — |
| IDP-03-048 | [ ] | P0 | 4 | Verification pending | Test foreign runtime target and role | Scope and viewer denial | 99da467; prior successful scope/role regression plus bound-target test; fresh CI pending |
| IDP-03-049 | [ ] | P0 | 16 | Open | Add tenant provisioning browser journey | Create draft, provision fixture, suspend/reactivate | — |
| IDP-03-050 | [ ] | P0 | 4 | Open | Document logical vs physical tenant lifecycle | No draft or fixture claimed live | — |
| IDP-03-051 | [ ] | P0 | 8 | External blocked | Verify actual tenant provisioning on staging | Identity, gateway and database records independently confirmed | Live required; fixture implemented (console/fixtures/external-acceptance.json) |
| IDP-03-052 | [ ] | P0 | 4 | External blocked | Verify suspension across real services | Active tokens and provider calls denied | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-04 — Developer identity, teams and RBAC

**Ownership:** kingsman, authorization, tenancy, security, console. **Original milestones:** 2,4,6,8,11,21,22,23. **Baseline references:** 68c3a29; 149e52b; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-04-001 | [x] | P0 | 2 | Closed | Implement reusable authorization code PKCE | S256 and fixed token endpoint tested | 68c3a29 / documented baseline |
| IDP-04-002 | [x] | P0 | 2 | Closed | Verify introspected token issuer and audience | Wrong claims denied | 68c3a29 / documented baseline |
| IDP-04-003 | [x] | P0 | 2 | Closed | Issue opaque managed console grant | One-time credential disclosure | 68c3a29 / documented baseline |
| IDP-04-004 | [x] | P0 | 2 | Closed | Persist only managed credential digest | Credential plaintext not listed | 68c3a29 / documented baseline |
| IDP-04-005 | [x] | P0 | 2 | Closed | Apply managed grant expiration | Expired token denied | 68c3a29 / documented baseline |
| IDP-04-006 | [x] | P0 | 2 | Closed | Revoke managed console grant | Subsequent request denied | 68c3a29 / documented baseline |
| IDP-04-007 | [x] | P0 | 2 | Closed | Scope managed grants to projects | Unassigned project denied | 68c3a29 / documented baseline |
| IDP-04-008 | [x] | P0 | 2 | Closed | Scope managed grants to environments | Production denied to staging editor | 68c3a29 / documented baseline |
| IDP-04-009 | [x] | P0 | 2 | Closed | Provide current-grant policy preview | Preview does not grant or execute | 68c3a29 / documented baseline |
| IDP-04-010 | [x] | P0 | 4 | Closed | Persist encrypted browser state optionally | Tokens and verifiers encrypted at rest | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (encrypted persistent store) |
| IDP-04-011 | [x] | P0 | 4 | Closed | Consume PKCE callback atomically | Same pending state cannot be taken twice | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (atomic take and replay denial) |
| IDP-04-012 | [x] | P0 | 4 | Closed | Test two database connection session reads | Same key and scope required | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (two connections, key and scope denial) |
| IDP-04-013 | [ ] | P0 | 4 | Needs enhancement | Complete ID-token verification | Signature, issuer, audience, nonce and expiry checked | 68c3a29; 149e52b; 54f454d |
| IDP-04-014 | [ ] | P0 | 4 | Open | Validate OIDC discovery metadata | Trusted issuer endpoints pinned | — |
| IDP-04-015 | [ ] | P0 | 4 | Open | Add nonce generation and persistence | Callback nonce matches initial request | — |
| IDP-04-016 | [ ] | P0 | 4 | Open | Add JWKS retrieval and caching | Bounded cache and key rotation | — |
| IDP-04-017 | [ ] | P0 | 4 | Open | Reject algorithm and key confusion | Unsupported algorithm/key rejected | — |
| IDP-04-018 | [ ] | P0 | 4 | Open | Bind access and ID token subject | Mismatch rejects login | — |
| IDP-04-019 | [ ] | P0 | 4 | Open | Implement refresh-token rotation | Reuse detection and encrypted storage | — |
| IDP-04-020 | [ ] | P0 | 4 | Open | Add session renewal and absolute lifetime | Idle renewal cannot extend absolute limit | — |
| IDP-04-021 | [ ] | P0 | 4 | Open | Add provider logout integration | Local revoke and trusted end-session endpoint | — |
| IDP-04-022 | [ ] | P0 | 4 | Open | Add global logout for principal | All matching sessions revoked | — |
| IDP-04-023 | [ ] | P0 | 4 | Open | Add authentication event audit | Login failure/success and revoke sanitized | — |
| IDP-04-024 | [x] | P0 | 4 | Closed | Add developer team entity contract | Stable team ID and owner metadata | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 024 passed (16/16 total, Node test runner with InputError shim); durable team identity and owner metadata; HTTP/browser acceptance not executed |
| IDP-04-025 | [x] | P0 | 4 | Closed | Implement team create and list | Authorized bounded project/team listing | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 025 passed (16/16 total, Node test runner with InputError shim); 50-row cursor traversal, membership and project/environment authorization; HTTP/browser acceptance not executed |
| IDP-04-026 | [x] | P0 | 4 | Closed | Implement team membership invitation | Expiring one-time invitation scoped to team | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 026 passed (16/16 total, Node test runner with InputError shim); expiring recipient-bound invitation, digest-only persistence; HTTP/browser acceptance not executed |
| IDP-04-027 | [x] | P0 | 4 | Closed | Implement invitation accept/reject | Token replay and foreign recipient denied | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 027 passed (16/16 total, Node test runner with InputError shim); accept/reject, foreign recipient denial and replay rejection; HTTP/browser acceptance not executed |
| IDP-04-028 | [x] | P0 | 4 | Closed | Implement invitation revoke | Pending invite invalidated | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 028 passed (16/16 total, Node test runner with InputError shim); pending invite revocation prevents redemption; HTTP/browser acceptance not executed |
| IDP-04-029 | [x] | P0 | 4 | Closed | Add team membership role mapping | Canonical policy maps role to grants | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 029 passed (16/16 total, Node test runner with InputError shim); team membership and custom role map to existing Console grant ceiling; no project grant issuance; HTTP/browser acceptance not executed |
| IDP-04-030 | [x] | P0 | 4 | Closed | Add team removal and last-owner guard | Last owner cannot be removed | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 030 passed (16/16 total, Node test runner with InputError shim); last-owner guard and member-removal revision fence; HTTP/browser acceptance not executed |
| IDP-04-031 | [x] | P0 | 4 | Closed | Add team ownership transfer | Independent approval and CAS | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 031 passed (16/16 total, Node test runner with InputError shim); independent eligible target approval and stale revision denial; HTTP/browser acceptance not executed |
| IDP-04-032 | [x] | P0 | 4 | Closed | Implement custom role definition | Explicit permissions and bounded names | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 032 passed (16/16 total, Node test runner with InputError shim); bounded custom roles with explicit team-local permissions; HTTP/browser acceptance not executed |
| IDP-04-033 | [x] | P0 | 4 | Closed | Implement role update with revision | Existing grant impact preview and audit | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 033 passed (16/16 total, Node test runner with InputError shim); digest-fenced impact preview, revision conflict and append-only audit; HTTP/browser acceptance not executed |
| IDP-04-034 | [x] | P0 | 4 | Closed | Implement role archive | Active assignments prevent unsafe archive | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 034 passed (16/16 total, Node test runner with InputError shim); active assignment prevents archival; HTTP/browser acceptance not executed |
| IDP-04-035 | [x] | P0 | 4 | Closed | Add role assignment lifecycle | No privilege beyond assigner's authority | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 035 passed (16/16 total, Node test runner with InputError shim); assign/unassign lifecycle and delegated escalation denial; HTTP/browser acceptance not executed |
| IDP-04-036 | [x] | P0 | 4 | Closed | Add deny precedence policy tests | Explicit deny wins over inherited allow | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 036 passed (16/16 total, Node test runner with InputError shim); explicit deny precedence for delegated permissions; HTTP/browser acceptance not executed |
| IDP-04-037 | [x] | P0 | 4 | Closed | Add effective-permission explanation | Inherited and direct permissions distinguished | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 037 passed (16/16 total, Node test runner with InputError shim); direct ceiling, inherited permissions and effective allow/deny explanation; HTTP/browser acceptance not executed |
| IDP-04-038 | [ ] | P0 | 4 | Open | Add service account creation | Machine identity separated from users | — |
| IDP-04-039 | [ ] | P0 | 4 | Open | Add service account scope rotation | Old key revoked and new secret one-time | — |
| IDP-04-040 | [ ] | P0 | 4 | Open | Add application API-key inventory | Redacted metadata and expiry | — |
| IDP-04-041 | [ ] | P0 | 4 | Open | Add API-key revocation | Target verifies revoked credentials | — |
| IDP-04-042 | [ ] | P0 | 4 | Open | Add emergency access process | Time-bound approval and audit | — |
| IDP-04-043 | [ ] | P0 | 4 | Open | Add MFA-required sensitive actions | Fresh verified authentication required | — |
| IDP-04-044 | [ ] | P1 | 4 | Open | Add access review export | Scoped membership and grant evidence | — |
| IDP-04-045 | [ ] | P0 | 4 | Open | Add team admin UI | Invite, revoke, assign and transfer controls | — |
| IDP-04-046 | [x] | P0 | 4 | Closed | Test delegated privilege escalation | Editor cannot create admin equivalent | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 046 passed (16/16 total, Node test runner with InputError shim); independent editor escalation regression; HTTP/browser acceptance not executed |
| IDP-04-047 | [ ] | P0 | 4 | Open | Test invitation concurrency and replay | Exactly one valid acceptance | — |
| IDP-04-048 | [ ] | P0 | 4 | Open | Test session refresh races | Rotated session cannot be replayed | — |
| IDP-04-049 | [ ] | P0 | 4 | Open | Test identity provider outages | Fail closed and show recoverable error | — |
| IDP-04-050 | [ ] | P0 | 16 | Open | Add developer/team browser acceptance | Owner invites, member scopes and revoke tested | — |
| IDP-04-051 | [ ] | P0 | 8 | External blocked | Validate real enterprise OIDC interoperability | Live provider conformance and logout evidence | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-05 — Secure shared hosting and reliability

**Ownership:** console, security, infra, storage, observability. **Original milestones:** 2,5,9,11,19,21,22,23,24,25. **Baseline references:** 149e52b; 54f454d; 68c3a29.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-05-001 | [x] | P0 | 2 | Closed | Enforce loopback listener and host validation | Non-loopback and invalid host denied | 68c3a29 / documented baseline |
| IDP-05-002 | [x] | P0 | 2 | Closed | Require same-origin browser session header | Cross-origin session mutation denied | 68c3a29 / documented baseline |
| IDP-05-003 | [x] | P0 | 2 | Closed | Bound login and API rate limits | Local request limit enforced | 68c3a29 / documented baseline |
| IDP-05-004 | [x] | P0 | 2 | Closed | Set no-store and security headers | Sensitive responses not cached | 68c3a29 / documented baseline |
| IDP-05-005 | [x] | P0 | 4 | Closed | Add encrypted SQLite browser-state store | Stable key decrypts correct scope only | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs |
| IDP-05-006 | [x] | P0 | 2 | Closed | Hash cookie identifiers before persistence | Plain session IDs absent from DB | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (hashed ID and no plaintext) |
| IDP-05-007 | [x] | P0 | 4 | Closed | Add atomic pending-state consumption | Database transaction removes one-time state | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (one-time take) |
| IDP-05-008 | [x] | P0 | 4 | Closed | Add cross-connection expiry and revocation tests | Expired, revoked and wrong-key reads denied | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (expiry and revocation) |
| IDP-05-009 | [ ] | P0 | 4 | Needs enhancement | Define shared-hosting opt-in configuration | Secure config validated before remote bind | 149e52b; 54f454d; 68c3a29 |
| IDP-05-010 | [ ] | P0 | 4 | Open | Introduce storage repository interfaces | Console services depend on durable contracts | — |
| IDP-05-011 | [ ] | P0 | 16 | Open | Implement PostgreSQL repository adapter | Project, tenant, grant and release transactions supported | — |
| IDP-05-012 | [ ] | P0 | 4 | Open | Add DB migration version table | Applied migrations tracked atomically | — |
| IDP-05-013 | [ ] | P0 | 4 | Open | Add migration upgrade/downgrade tests | Existing local data preserved or documented | — |
| IDP-05-014 | [ ] | P0 | 4 | Open | Implement multi-writer CAS tests | No lost update under independent connections | — |
| IDP-05-015 | [ ] | P0 | 4 | Open | Add distributed rate-limit adapter | Shared limit across replicas | — |
| IDP-05-016 | [ ] | P0 | 4 | Open | Add durable session store contract test | SQLite and production adapter same semantics | — |
| IDP-05-017 | [ ] | P0 | 4 | Open | Add encryption key versioning | Old records readable during rotation | — |
| IDP-05-018 | [ ] | P0 | 4 | Open | Add key rotation job | Records re-encrypted with audit, no token logs | — |
| IDP-05-019 | [ ] | P0 | 4 | Open | Add session cleanup worker | Bounded expiry deletion without active loss | — |
| IDP-05-020 | [ ] | P0 | 4 | Open | Configure secure HTTPS cookie options | Secure, HttpOnly, appropriate SameSite | — |
| IDP-05-021 | [ ] | P0 | 4 | Open | Add explicit external URL validation | Configured scheme/host/path trusted | — |
| IDP-05-022 | [ ] | P0 | 4 | Open | Add trusted proxy configuration | Forwarded headers only from configured ingress | — |
| IDP-05-023 | [ ] | P0 | 4 | Open | Add CSRF token issuance | Per-session unpredictable token | — |
| IDP-05-024 | [ ] | P0 | 4 | Open | Enforce CSRF on all cookie mutations | Missing/mismatched token rejected | — |
| IDP-05-025 | [ ] | P0 | 4 | Open | Validate Origin and Fetch Metadata | Cross-site requests fail closed | — |
| IDP-05-026 | [ ] | P0 | 4 | Open | Add strict content security policy | No arbitrary script or frame loading | — |
| IDP-05-027 | [ ] | P0 | 4 | Open | Add secure CORS policy | No wildcard credentialed origin | — |
| IDP-05-028 | [ ] | P0 | 4 | Open | Add request/body/header timeouts | Slow client cannot monopolize connection | — |
| IDP-05-029 | [ ] | P0 | 4 | Open | Add graceful shutdown and readiness | Inflight requests drain; unhealthy replica not ready | — |
| IDP-05-030 | [ ] | P0 | 4 | Open | Add liveness endpoint | No sensitive data or provider secrets | — |
| IDP-05-031 | [ ] | P0 | 4 | Open | Add readiness dependency checks | Database and key configuration verified | — |
| IDP-05-032 | [ ] | P0 | 4 | Open | Add structured server logs | Correlation ID and redacted status | — |
| IDP-05-033 | [ ] | P0 | 4 | Open | Add OpenTelemetry tracing | Request and provider spans with bounded attributes | — |
| IDP-05-034 | [ ] | P0 | 4 | Open | Add external audit sink interface | Append-only evidence sink and failure handling | — |
| IDP-05-035 | [ ] | P0 | 4 | Open | Implement audit sink mock | Failure, retry and duplicate event tested | — |
| IDP-05-036 | [ ] | P0 | 4 | Open | Add backup snapshot command | Consistent database snapshot with checksum | — |
| IDP-05-037 | [ ] | P0 | 4 | Open | Add restore validation command | Snapshot integrity and migration compatibility checked | — |
| IDP-05-038 | [ ] | P0 | 4 | Open | Add backup retention configuration | Bounded policy and encrypted destination | — |
| IDP-05-039 | [ ] | P0 | 4 | Open | Add disaster recovery runbook | Recovery and verification steps documented | — |
| IDP-05-040 | [ ] | P0 | 4 | Open | Add shared-hosting Helm values | TLS ingress, secret refs and health probes | — |
| IDP-05-041 | [ ] | P0 | 4 | Open | Add NetworkPolicy template | Only approved ingress and database egress | — |
| IDP-05-042 | [ ] | P0 | 4 | Open | Add non-root container defaults | Read-only filesystem and restricted capabilities | — |
| IDP-05-043 | [ ] | P0 | 4 | Open | Add resource requests/limits | CPU and memory budgets configured | — |
| IDP-05-044 | [ ] | P0 | 4 | Open | Add replica and pod-disruption settings | Explicit availability baseline | — |
| IDP-05-045 | [ ] | P0 | 4 | Open | Add deployment readiness checklist | No public bind before all P0 controls pass | — |
| IDP-05-046 | [ ] | P0 | 4 | Open | Test two-instance session continuity | Login on one instance, access on another | — |
| IDP-05-047 | [ ] | P0 | 4 | Open | Test cross-instance logout | All replicas deny revoked session | — |
| IDP-05-048 | [ ] | P0 | 4 | Open | Test distributed rate limiting | Combined requests enforce one limit | — |
| IDP-05-049 | [ ] | P0 | 4 | Open | Test backup/restore end to end | Restored data and access policy verified | — |
| IDP-05-050 | [ ] | P0 | 16 | Open | Add shared-hosting local integration harness | Two app instances, durable DB and mocked IdP | — |
| IDP-05-051 | [ ] | P0 | 4 | Open | Add load and resource exhaustion tests | Bounded memory and latency reported | — |
| IDP-05-052 | [ ] | P0 | 4 | Open | Add threat model and abuse case review | Trust boundaries and mitigations documented | — |
| IDP-05-053 | [ ] | P0 | 8 | External blocked | Verify TLS ingress on staging | Real certificate, proxy and cookie evidence | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-05-054 | [ ] | P0 | 8 | External blocked | Verify production database failover | Replica recovery and integrity measured | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-05-055 | [ ] | P0 | 4 | External blocked | Validate actual backup destination and restore | Independent recovery evidence | Live required; fixture implemented (console/fixtures/external-acceptance.json) |

## IDP-06 — Golden-path templates, MCP and developer tooling

**Ownership:** mcp, cli, catalog, types, ui-core, murphi-ui, murph-appui, i18n, validations. **Original milestones:** 16,17,18,20,21,22,23,24. **Baseline references:** 68c3a29; bf56abe; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-06-001 | [x] | P0 | 2 | Closed | Discover canonical scaffold profiles | Console and MCP use same catalog | 68c3a29 / documented baseline |
| IDP-06-002 | [x] | P0 | 2 | Closed | Generate customized application plan | Canonical files match requested profile | 68c3a29 / documented baseline |
| IDP-06-003 | [x] | P0 | 2 | Closed | Reject arbitrary MCP tools | Read-only allowlist denies apply_plan | 68c3a29 / documented baseline |
| IDP-06-004 | [x] | P0 | 2 | Closed | Validate generated path safety | Traversal and conflicting paths denied | 68c3a29 / documented baseline |
| IDP-06-005 | [x] | P0 | 2 | Closed | Download reviewed JSON generation plan | Exact files and commands preserved | 68c3a29 / documented baseline |
| IDP-06-006 | [x] | P0 | 2 | Closed | Review digest-fenced local installation | Changed digest rejected | 68c3a29 / documented baseline |
| IDP-06-007 | [x] | P0 | 2 | Closed | Prevent local scaffold overwrite | Existing directory unchanged | 68c3a29 / documented baseline |
| IDP-06-008 | [x] | P0 | 2 | Closed | Ensure installer executes no commands | Installation result executed false | 68c3a29 / documented baseline |
| IDP-06-009 | [x] | P0 | 2 | Closed | Expose typed fixed API explorer | No unrestricted proxy | 68c3a29 / documented baseline |
| IDP-06-010 | [x] | P0 | 2 | Closed | Provide catalog-grounded developer guidance | Bounded public sources and confirmation | 68c3a29 / documented baseline |
| IDP-06-011 | [x] | P0 | 2 | Closed | Export shared branding tokens | Contrast and token schema tested | 68c3a29 / documented baseline |
| IDP-06-012 | [x] | P0 | 2 | Closed | Provide localization fallback preview | Placeholder and fallback audit available | 68c3a29 / documented baseline |
| IDP-06-013 | [x] | P0 | 4 | Closed | Export immutable TAR source archive | Canonical path validation reused | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs; tests/console-software-releases.test.mjs |
| IDP-06-014 | [x] | P0 | 4 | Closed | Add manifest digest checks | Archive and file hashes present | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs; console/fixtures/operations.test.mjs |
| IDP-06-015 | [ ] | P0 | 4 | Verification pending | Add archive extraction integration test | Standard tar extracts all expected paths | f657bb8; standard TAR extraction integration test; fresh CI pending |
| IDP-06-016 | [ ] | P0 | 4 | Verification pending | Add archive manifest round-trip test | Extracted file hashes match manifest | f657bb8; extracted file digest round-trip test; fresh CI pending |
| IDP-06-017 | [ ] | P0 | 4 | Verification pending | Add archive size budget test | Oversized and reserved paths rejected | f657bb8; byte/count/reserved path budget tests; fresh CI pending |
| IDP-06-018 | [ ] | P0 | 4 | Open | Add source download to scaffold preview | Unregistered reviewed template downloadable | — |
| IDP-06-019 | [ ] | P0 | 4 | Open | Add template version registry | Version and source commit bound to profile | — |
| IDP-06-020 | [ ] | P0 | 4 | Open | Add template approval state | Only reviewed versions listed for golden path | — |
| IDP-06-021 | [ ] | P0 | 4 | Open | Add template deprecation lifecycle | Deprecated template warns and replacement shown | — |
| IDP-06-022 | [ ] | P0 | 4 | Open | Add template package compatibility matrix | Supported Node/pnpm and package versions recorded | — |
| IDP-06-023 | [ ] | P0 | 4 | Open | Add template capability selection UI | Required and optional capabilities shown | — |
| IDP-06-024 | [ ] | P0 | 4 | Open | Add template parameter schema form | Canonical validation errors surfaced | — |
| IDP-06-025 | [ ] | P0 | 4 | Open | Add template documentation preview | README and setup instructions available | — |
| IDP-06-026 | [ ] | P0 | 4 | Open | Add template dependency lock verification | Frozen lockfile build in fixture | — |
| IDP-06-027 | [ ] | P0 | 4 | Open | Build downloaded Node template | Clean extraction and test pass | — |
| IDP-06-028 | [ ] | P0 | 4 | Open | Build downloaded React template | Clean extraction and production build pass | — |
| IDP-06-029 | [ ] | P0 | 4 | Open | Build downloaded full-stack template | API/UI and tests pass | — |
| IDP-06-030 | [ ] | P0 | 4 | Open | Build downloaded React Native template | Typecheck and platform smoke test | — |
| IDP-06-031 | [ ] | P0 | 4 | Open | Add template migration guidance | Old template update steps documented | — |
| IDP-06-032 | [ ] | P2 | 4 | Open | Add template search and tags | Profile and capability filtering | — |
| IDP-06-033 | [ ] | P2 | 4 | Open | Add template usage telemetry | No source contents or developer secrets recorded | — |
| IDP-06-034 | [ ] | P2 | 4 | Open | Add developer guide feedback action | Scoped feedback with bounded text | — |
| IDP-06-035 | [ ] | P0 | 4 | Open | Add MCP tool confirmation for mutations | Explicit reviewed action; no autonomous execution | — |
| IDP-06-036 | [ ] | P0 | 4 | Open | Add MCP operation budget and cancellation | Per-request tool cap and timeout | — |
| IDP-06-037 | [ ] | P0 | 4 | Open | Add MCP prompt injection regression | Retrieved documentation cannot grant tools | — |
| IDP-06-038 | [ ] | P2 | 4 | Open | Add package dependency graph preview | Actual manifest dependencies only | — |
| IDP-06-039 | [ ] | P1 | 4 | Open | Add package API example validation | Example typechecks against current declarations | — |
| IDP-06-040 | [ ] | P2 | 4 | Needs enhancement | Expand hooks/state/data-fetching playground | Deterministic interactive sample | Documented existing workspace; exact extension not verified |
| IDP-06-041 | [ ] | P2 | 4 | Needs enhancement | Expand forms and validation playground | Invalid, async and nested examples | Documented existing workspace; exact extension not verified |
| IDP-06-042 | [ ] | P2 | 4 | Needs enhancement | Expand component state coverage | Loading, empty, error, disabled, focus states | Documented existing workspace; exact extension not verified |
| IDP-06-043 | [ ] | P2 | 4 | Open | Add native component capability preview | Web/native boundaries clearly labeled | — |
| IDP-06-044 | [ ] | P2 | 4 | Needs enhancement | Add theme typography and icon lifecycle | Versioned shared tokens and icon preview | Documented existing workspace; exact extension not verified |
| IDP-06-045 | [ ] | P2 | 4 | Open | Add translation catalog import validation | Unsafe keys and invalid placeholders denied | — |
| IDP-06-046 | [ ] | P2 | 4 | Open | Add translation editor accessibility tests | Keyboard editing and error announcement | — |
| IDP-06-047 | [ ] | P2 | 4 | Open | Add developer toolkit mobile viewport tests | No horizontal overflow in primary flows | — |
| IDP-06-048 | [ ] | P0 | 4 | Open | Add template download browser test | Browser receives archive with expected digest | — |
| IDP-06-049 | [ ] | P0 | 4 | Open | Add template authoring SOP | Review, version, validate and publish steps | — |

## IDP-07 — Product analytics, reporting, Miner and growth

**Ownership:** miner, charts, reporting, growth, sdk, data-exchange. **Original milestones:** 14,19,21,22,23,24. **Baseline references:** 68c3a29; docs/CONSOLE_IDP_ROADMAP.md.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-07-001 | [x] | P1 | 2 | Closed | Expose Miner report workspace | Existing browser report scenario passed | 68c3a29 / documented baseline |
| IDP-07-002 | [x] | P1 | 2 | Closed | Build funnel report | Existing Miner report action returns ordered steps | 68c3a29 / documented baseline |
| IDP-07-003 | [x] | P1 | 2 | Closed | Save cohort definition | Canonical targeting service persists cohort | 68c3a29 / documented baseline |
| IDP-07-004 | [x] | P1 | 2 | Closed | Create experiment draft | Existing experiment fixture supports draft | 68c3a29 / documented baseline |
| IDP-07-005 | [x] | P1 | 2 | Closed | Launch and stop experiment | Canonical actions exposed in operator UI | 68c3a29 / documented baseline |
| IDP-07-006 | [ ] | P1 | 4 | Needs enhancement | Provide product KPI dashboard | Saved dashboards and broader trends missing | 68c3a29; docs/CONSOLE_IDP_ROADMAP.md |
| IDP-07-007 | [x] | P1 | 4 | Closed | Define standard event taxonomy | Event names, versions and allowed properties | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 007 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); immutable v1 event names and allowlisted channel schema; full runtime/browser unverified |
| IDP-07-008 | [x] | P1 | 4 | Closed | Add event schema registration | Unknown or incompatible payload rejected | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 008 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); schema registration rejects incompatible overrides and invalid enum payload; full runtime/browser unverified |
| IDP-07-009 | [ ] | P1 | 4 | Open | Add product event ingestion examples | Generated application sends canonical events | — |
| IDP-07-010 | [x] | P1 | 4 | Closed | Add deterministic analytics seed generator | Repeatable users/events and time windows | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 010 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); fixture-only deterministic seed with stable pseudonymous subjects and UTC timestamps; full runtime/browser unverified |
| IDP-07-011 | [x] | P1 | 4 | Closed | Add event deduplication key policy | Duplicate events not counted twice | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 011 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); canonical Miner engine deduplicates concurrent identical ingestion and rejects conflicting event ID; full runtime/browser unverified |
| IDP-07-012 | [x] | P1 | 4 | Closed | Add event ingestion size limits | Oversized properties and batch rejected | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 012 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); 100-event / 64 KiB package batch limit and 4 KiB properties limit; full runtime/browser unverified |
| IDP-07-013 | [x] | P1 | 4 | Closed | Add sensitive property redaction | Disallowed PII excluded | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 013 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); unknown sensitive properties dropped before canonical persistence; no consent denied; full runtime/browser unverified |
| IDP-07-014 | [x] | P1 | 4 | Closed | Add event ingestion failure diagnostics | Retryable errors and rejected counts visible | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 014 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); sanitized accepted/duplicate/rejected counts and retryable error classification; full runtime/browser unverified |
| IDP-07-015 | [ ] | P1 | 4 | Open | Add event stream health panel | Freshness and last accepted event shown | — |
| IDP-07-016 | [x] | P1 | 4 | Closed | Add saved dashboard CRUD | Owner and project scope enforced | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 016 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); private saved dashboard CRUD fenced by owner, tenant, project and environment; full runtime/browser unverified |
| IDP-07-017 | [x] | P1 | 4 | Closed | Add dashboard revision control | Concurrent edit conflict | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 017 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); transactional revision-controlled update and delete; full runtime/browser unverified |
| IDP-07-018 | [x] | P1 | 4 | Closed | Add dashboard widget model | Approved KPI and report kinds only | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 018 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); bounded unique allowlisted widget types; full runtime/browser unverified |
| IDP-07-019 | [ ] | P1 | 4 | Open | Add time-window picker | UTC boundaries and max range enforced | — |
| IDP-07-020 | [x] | P1 | 4 | Closed | Add daily active users metric | Deterministic fixture matches expected count | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 020 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); distinct active users over the last 24 hours of selected window; half-open UTC range; full runtime/browser unverified |
| IDP-07-021 | [x] | P1 | 4 | Closed | Add weekly/monthly active users | Distinct subject counts validated | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 021 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); distinct 7- and 30-day active users with incomplete-window indicators; full runtime/browser unverified |
| IDP-07-022 | [x] | P1 | 4 | Closed | Add activation conversion KPI | Defined first-value event and denominator | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 022 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); ordered signup-to-activation conversion with explicit denominator and empty-window null; full runtime/browser unverified |
| IDP-07-023 | [ ] | P1 | 4 | Open | Add retention curve widget | Cohort window and missing periods explained | — |
| IDP-07-024 | [ ] | P1 | 4 | Open | Add funnel comparison chart | Conversion and drop-off from canonical report | — |
| IDP-07-025 | [ ] | P1 | 4 | Open | Add cohort segmentation widget | Scoped segment and bounded cardinality | — |
| IDP-07-026 | [x] | P1 | 4 | Closed | Add event volume trend | Zero-event buckets shown correctly | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 026 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); UTC event-volume buckets with explicit zero days; full runtime/browser unverified |
| IDP-07-027 | [ ] | P1 | 4 | Open | Add revenue metric integration | Canonical billing aggregate, no double-counting | — |
| IDP-07-028 | [ ] | P2 | 4 | Open | Add analytics report cache policy | Scope and window in cache key | — |
| IDP-07-029 | [ ] | P1 | 4 | Open | Add expensive query cancellation | Timeout and bounded execution | — |
| IDP-07-030 | [ ] | P1 | 4 | Open | Add report drilldown privacy policy | No unauthorized raw subject data | — |
| IDP-07-031 | [ ] | P1 | 4 | Open | Add dashboard export snapshot | Authorized projected values and timestamp | — |
| IDP-07-032 | [ ] | P1 | 4 | Open | Add report scheduling UI | Registered report types only | — |
| IDP-07-033 | [ ] | P1 | 4 | Open | Add scheduled report delivery fixture | Generated snapshot and delivery evidence | — |
| IDP-07-034 | [ ] | P1 | 4 | Open | Add scheduled report retry UI | Existing idempotency and retry policy reused | — |
| IDP-07-035 | [ ] | P1 | 4 | Open | Add experiment result confidence metadata | Sample size and limitations shown | — |
| IDP-07-036 | [ ] | P1 | 4 | Open | Add experiment exposure validation | Unknown variant and duplicate exposure denied | — |
| IDP-07-037 | [ ] | P1 | 4 | Open | Add experiment result export | Scoped, aggregate evidence | — |
| IDP-07-038 | [ ] | P1 | 4 | Open | Add growth campaign lifecycle | Draft, launch, pause, archive transitions | — |
| IDP-07-039 | [ ] | P1 | 4 | Open | Add referral policy management | Eligibility and limits via canonical growth logic | — |
| IDP-07-040 | [ ] | P1 | 4 | Open | Add referral abuse safeguards | Duplicate identity and excessive redemption denied | — |
| IDP-07-041 | [ ] | P1 | 4 | Open | Add coupon performance analytics | Redemption and conversion summaries | — |
| IDP-07-042 | [ ] | P2 | 4 | Open | Add campaign attribution contract | Explicit source/medium and attribution window | — |
| IDP-07-043 | [ ] | P2 | 4 | Open | Add campaign conversion fixture | Known event sequence yields expected attribution | — |
| IDP-07-044 | [ ] | P1 | 4 | Open | Add analytics permissions matrix | Viewer read, operator action, foreign tenant denial | — |
| IDP-07-045 | [ ] | P1 | 4 | Open | Test analytics timezone and empty windows | Deterministic bucket boundaries | — |
| IDP-07-046 | [ ] | P1 | 4 | Open | Test large-event query limits | Bounded results and safe degradation | — |
| IDP-07-047 | [x] | P1 | 4 | Closed | Test dashboard stale revision | Concurrent writer conflict | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 047 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); concurrent stale dashboard updates: one success and one conflict; full runtime/browser unverified |
| IDP-07-048 | [ ] | P1 | 16 | Open | Add analytics browser golden path | Seed events, save dashboard, run funnel and experiment | — |
| IDP-07-049 | [ ] | P1 | 4 | Open | Add analytics privacy SOP | Consent, deletion, retention and reporting caveats | — |
| IDP-07-050 | [ ] | P0 | 4 | External blocked | Verify live application event ingestion | Real app event arrives with matching scope | Live required; fixture implemented (console/fixtures/external-acceptance.json) |

## IDP-08 — Remote configuration, feature flags and experiments

**Ownership:** remote-config, miner, sdk, kingsman, console. **Original milestones:** 3,6,14,16,21,22,23,24. **Baseline references:** 68c3a29; docs/CONSOLE_IDP_ROADMAP.md.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-08-001 | [x] | P1 | 2 | Closed | Save versioned remote configuration draft | Canonical revision stored | 68c3a29 / documented baseline |
| IDP-08-002 | [x] | P1 | 2 | Closed | Display published/draft JSON diff | Existing browser diff available | 68c3a29 / documented baseline |
| IDP-08-003 | [x] | P1 | 2 | Closed | Submit configuration for review | Draft becomes pending | 68c3a29 / documented baseline |
| IDP-08-004 | [x] | P1 | 2 | Closed | Require separate publication reviewer | Self-approval denied | 68c3a29 / documented baseline |
| IDP-08-005 | [x] | P1 | 2 | Closed | Reject configuration review | Rejected revision not published | 68c3a29 / documented baseline |
| IDP-08-006 | [x] | P1 | 2 | Closed | Restore prior published revision | Prior content restored as new revision | 68c3a29 / documented baseline |
| IDP-08-007 | [x] | P1 | 2 | Closed | Serve public configuration with ETag | Browser fixture verifies conditional read | 68c3a29 / documented baseline |
| IDP-08-008 | [x] | P1 | 2 | Closed | Deny private configuration public access | Private endpoint remains protected | 68c3a29 / documented baseline |
| IDP-08-009 | [x] | P1 | 2 | Closed | Manage experiment draft and launch | Existing Miner lifecycle tested | 68c3a29 / documented baseline |
| IDP-08-010 | [ ] | P1 | 4 | Needs enhancement | Add configuration schema validation workflow | Explicit per-document schema and compatibility checks | 68c3a29; docs/CONSOLE_IDP_ROADMAP.md |
| IDP-08-011 | [x] | P1 | 4 | Closed | Add config namespace registry | Public/private namespace and owner defined | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-011 passed (16/16, equivalent Node test runner); host-registered owner label and audience-scoped public/private schema metadata; HTTP/browser/provider integration unverified |
| IDP-08-012 | [x] | P1 | 4 | Closed | Add config schema version model | Schema revision linked to draft | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-012 passed (16/16, equivalent Node test runner); immutable schema snapshot recorded with draft and read after SQLite reopen; HTTP/browser/provider integration unverified |
| IDP-08-013 | [x] | P1 | 4 | Closed | Add schema compatibility check | Breaking changes flagged before approval | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-013 passed (16/16, equivalent Node test runner); breaking field changes and stale schema approval rejected; HTTP/browser/provider integration unverified |
| IDP-08-014 | [ ] | P1 | 4 | Open | Add typed config editor | Invalid field type shows precise validation error | — |
| IDP-08-015 | [x] | P1 | 4 | Closed | Add config key search | Search only authorized document | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-015 passed (16/16, equivalent Node test runner); authorized bounded key-path search within selected stored revision; HTTP/browser/provider integration unverified |
| IDP-08-016 | [ ] | P1 | 4 | Open | Add per-environment config comparison | Scoped diffs and no secret exposure | — |
| IDP-08-017 | [ ] | P1 | 4 | Open | Add environment config promotion | Separate target revision and approval | — |
| IDP-08-018 | [ ] | P1 | 4 | Open | Add promotion conflict handling | Stale source/target returns conflict | — |
| IDP-08-019 | [ ] | P1 | 4 | Open | Add scheduled publish request | UTC time and exact approved digest | — |
| IDP-08-020 | [ ] | P1 | 4 | Open | Add durable scheduling job | Restart preserves pending publish | — |
| IDP-08-021 | [ ] | P1 | 4 | Open | Add scheduled publish cancellation | Only authorized pending request cancelled | — |
| IDP-08-022 | [ ] | P1 | 4 | Open | Add scheduled execution preflight | Revoked approval or drift prevents publish | — |
| IDP-08-023 | [x] | P1 | 4 | Closed | Add rollout percentage rule | Bounded deterministic percentage assignment | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-023 passed (16/16, equivalent Node test runner); bounded integer percentage and minimum-version checks using existing rollout evaluator; HTTP/browser/provider integration unverified |
| IDP-08-024 | [ ] | P1 | 4 | Open | Add targeting rules editor | Supported operators and attributes validated | — |
| IDP-08-025 | [x] | P1 | 4 | Closed | Add targeting rule preview | Fixture subjects evaluated without mutation | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-025 passed (16/16, equivalent Node test runner); read-only scoped fixture preview with validated rules and attributes; HTTP/browser/provider integration unverified |
| IDP-08-026 | [x] | P1 | 4 | Closed | Add allow/deny precedence | Deny rule overrides broad rollout | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-026 passed (16/16, equivalent Node test runner); explicit matching deny overrides allow and broad rollout; HTTP/browser/provider integration unverified |
| IDP-08-027 | [ ] | P1 | 4 | Open | Add rollout cohort binding | Canonical Miner cohort reference validated | — |
| IDP-08-028 | [ ] | P1 | 4 | Open | Add staged rollout plan | Step percentages and time windows defined | — |
| IDP-08-029 | [ ] | P1 | 4 | Open | Add rollout progression worker | Expected revision and lease enforced | — |
| IDP-08-030 | [ ] | P1 | 4 | Open | Add rollout halt action | Future stages stop immediately | — |
| IDP-08-031 | [ ] | P0 | 4 | Open | Add emergency kill switch | Authorized urgent disable and audit | — |
| IDP-08-032 | [ ] | P1 | 4 | Open | Add emergency rollback workflow | Prior safe revision restored | — |
| IDP-08-033 | [ ] | P1 | 4 | Open | Add rollback safety preflight | Schema compatibility and current revision checked | — |
| IDP-08-034 | [ ] | P1 | 4 | Open | Add feature flag archive policy | Referenced flag cannot silently disappear | — |
| IDP-08-035 | [x] | P1 | 4 | Closed | Add flag default/fallback behavior | Offline client receives safe default | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-035 passed (16/16, equivalent Node test runner); native reader and opt-in fail-closed browser reader return safe default on offline revalidation; HTTP/browser/provider integration unverified |
| IDP-08-036 | [x] | P1 | 4 | Closed | Add config SDK cache policy test | ETag and expiry behavior correct | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-036 passed (16/16, equivalent Node test runner); conditional ETag request, exact refresh expiry, reset semantics; HTTP/browser/provider integration unverified |
| IDP-08-037 | [ ] | P1 | 4 | Open | Add config change notification | Canonical event emitted once per revision | — |
| IDP-08-038 | [x] | P1 | 4 | Closed | Add revision history pagination | Bounded immutable published history | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-038 passed (16/16, equivalent Node test runner); 52 immutable published revisions traversed in pages of at most 25; HTTP/browser/provider integration unverified |
| IDP-08-039 | [ ] | P1 | 4 | Open | Add rollout audit timeline | Actor, scope, digest and timestamp visible | — |
| IDP-08-040 | [x] | P1 | 4 | Closed | Add configuration export/import review | Imported content validated before draft | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-040 passed (16/16, equivalent Node test runner); scope/digest/schema-validated snapshot import review without publishing; HTTP/browser/provider integration unverified |
| IDP-08-041 | [x] | P0 | 4 | Closed | Add secret-like value detection | Sensitive values rejected or flagged | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-041 passed (16/16, equivalent Node test runner); secret-like field names and common credential patterns rejected before draft persistence; heuristic only; HTTP/browser/provider integration unverified |
| IDP-08-042 | [x] | P1 | 4 | Closed | Test concurrent publish and rollback | Exactly one valid revision wins | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-042 passed (16/16, equivalent Node test runner); overlapping approval and rollback attempts with explicit expected-published fence; single winner in transactional fixture; HTTP/browser/provider integration unverified |
| IDP-08-043 | [ ] | P0 | 4 | Open | Test scheduled approval revocation | No publication after revoke | — |
| IDP-08-044 | [x] | P1 | 4 | Closed | Test deterministic rollout allocation | Same subject consistently assigned | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-044 passed (16/16, equivalent Node test runner); stable subject allocation across restart with 100 deterministic fixture subjects; HTTP/browser/provider integration unverified |
| IDP-08-045 | [x] | P1 | 4 | Closed | Test rollout isolation | Foreign tenant cannot evaluate private config | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-045 passed (16/16, equivalent Node test runner); foreign tenant/project/environment cannot preview stored private rollout; requires trusted host actor; HTTP/browser/provider integration unverified |
| IDP-08-046 | [ ] | P0 | 4 | Open | Test kill switch under provider failure | Safe state and explicit failure | — |
| IDP-08-047 | [ ] | P1 | 16 | Open | Add staged rollout browser scenario | Draft, approve, schedule, halt and restore | — |
| IDP-08-048 | [ ] | P1 | 4 | Open | Document configuration release SOP | Approval, rollout and emergency steps | — |
| IDP-08-049 | [ ] | P0 | 4 | External blocked | Validate client rollout on staging | Real generated app consumes intended revision | Live required; fixture implemented (console/fixtures/external-acceptance.json) |

## IDP-09 — Infrastructure, deployments, Infisical and observability

**Ownership:** infra, adapters, harbor, security, observability. **Original milestones:** 7,8,9,19,21,22,23,24,25. **Baseline references:** 68c3a29; docs/CONSOLE_CONTROL_PLANE.md.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-09-001 | [x] | P1 | 2 | Closed | Generate canonical AWS and Helm plan | Existing MCP infrastructure reference assets | 68c3a29 / documented baseline |
| IDP-09-002 | [x] | P1 | 2 | Closed | Propose bounded Kubernetes deployment | Host-bound controller fixture | 68c3a29 / documented baseline |
| IDP-09-003 | [x] | P0 | 2 | Closed | Require independent deployment approval | Exact reviewed proposal only | 68c3a29 / documented baseline |
| IDP-09-004 | [x] | P1 | 2 | Closed | Execute approved mock deployment | Existing acceptance fixture | 68c3a29 / documented baseline |
| IDP-09-005 | [x] | P1 | 2 | Closed | Record deployment and drift history | Bounded observed evidence | 68c3a29 / documented baseline |
| IDP-09-006 | [x] | P1 | 2 | Closed | Provide rollback and recovery workflow | Existing mock controller paths | 68c3a29 / documented baseline |
| IDP-09-007 | [ ] | P1 | 4 | Needs enhancement | Expand AWS inventory workspace | Bounded cloud discovery and real credentials missing | 68c3a29; docs/CONSOLE_CONTROL_PLANE.md |
| IDP-09-008 | [ ] | P1 | 4 | Needs enhancement | Add Infisical sync status projection | Host-bound redacted observation exists | 68c3a29; docs/CONSOLE_CONTROL_PLANE.md |
| IDP-09-009 | [ ] | P1 | 4 | Open | Add environment deployment binding registry | Project/environment/workload exact match | — |
| IDP-09-010 | [ ] | P1 | 4 | Open | Link release artifact digest to deployment proposal | Immutable source and image refs | — |
| IDP-09-011 | [ ] | P1 | 4 | Open | Validate container image digest policy | Mutable tags rejected for production | — |
| IDP-09-012 | [ ] | P1 | 4 | Open | Add deployment preflight validation | Resource, config, quota and dependency checks | — |
| IDP-09-013 | [ ] | P1 | 4 | Open | Add infrastructure change preview | OpenTofu plan summary without secrets | — |
| IDP-09-014 | [ ] | P1 | 4 | Open | Add plan approval record | Plan digest and independent reviewer recorded | — |
| IDP-09-015 | [ ] | P1 | 4 | Open | Add controlled OpenTofu execution adapter | Explicit host command allowlist and timeout | — |
| IDP-09-016 | [ ] | P1 | 4 | Open | Add plan expiry enforcement | Stale plan cannot execute | — |
| IDP-09-017 | [ ] | P1 | 4 | Open | Add AWS inventory mock fixture | VPC, subnet, EC2, EKS and RDS sample records | — |
| IDP-09-018 | [ ] | P1 | 4 | Open | Add AWS inventory pagination adapter | Bounded service-specific cursors | — |
| IDP-09-019 | [ ] | P1 | 4 | Open | Add AWS region/account scope validation | Unconfigured account denied | — |
| IDP-09-020 | [ ] | P1 | 4 | Open | Add resource dependency graph | Network, cluster and workload relationships | — |
| IDP-09-021 | [ ] | P1 | 4 | Open | Add Kubernetes workload health summary | Observed generation and status mapped | — |
| IDP-09-022 | [ ] | P1 | 4 | Open | Add Kubernetes namespace inventory | Only configured namespaces visible | — |
| IDP-09-023 | [ ] | P1 | 4 | Open | Add deployment readiness timeout | Failed readiness recorded, not marked deployed | — |
| IDP-09-024 | [ ] | P1 | 4 | Open | Add rollback verification | Restored workload digest and health observed | — |
| IDP-09-025 | [ ] | P1 | 4 | Open | Add drift remediation preview | Diff and remediation reason reviewed | — |
| IDP-09-026 | [ ] | P1 | 4 | Open | Add deployment history cursor | Bounded audit and operation history | — |
| IDP-09-027 | [ ] | P1 | 4 | Open | Add deployment failure simulation | Partial apply, timeout and drift fixtures | — |
| IDP-09-028 | [ ] | P1 | 4 | Open | Add provider operation idempotency | Retry cannot duplicate deployment | — |
| IDP-09-029 | [ ] | P1 | 4 | Open | Add interrupted deployment reconcile test | Recovery uses observed state | — |
| IDP-09-030 | [ ] | P1 | 4 | Open | Add Infisical reference catalog | Names and paths only, no secret values | — |
| IDP-09-031 | [ ] | P1 | 4 | Open | Add reference change approval | Exact reference revision and scope checked | — |
| IDP-09-032 | [ ] | P1 | 4 | Open | Add secret rotation request contract | Host-bound provider action | — |
| IDP-09-033 | [ ] | P1 | 4 | Open | Add mock rotation fixture | Success, stale revision and failure outcomes | — |
| IDP-09-034 | [ ] | P1 | 4 | Open | Add rotation evidence view | Timestamp and version metadata, never values | — |
| IDP-09-035 | [ ] | P1 | 4 | Open | Add secret access policy preview | Actor and reference access evaluated | — |
| IDP-09-036 | [ ] | P1 | 4 | Open | Add secret sync stale-state indicator | Unavailable provider not healthy | — |
| IDP-09-037 | [ ] | P1 | 4 | Open | Add scoped observability log query | Redacted bounded filters and pagination | — |
| IDP-09-038 | [ ] | P1 | 4 | Open | Add trace lookup by correlation ID | Cross-tenant trace denied | — |
| IDP-09-039 | [ ] | P1 | 4 | Open | Add metric query allowlist | Fixed metrics and bounded time windows | — |
| IDP-09-040 | [ ] | P1 | 4 | Open | Add service SLO configuration | Explicit threshold and measurement source | — |
| IDP-09-041 | [ ] | P1 | 4 | Open | Add incident timeline model | Deployments and alerts correlated | — |
| IDP-09-042 | [ ] | P1 | 4 | Open | Add operational alert fixture | Deterministic degraded-service events | — |
| IDP-09-043 | [ ] | P2 | 4 | Open | Add cloud cost estimate preview | Assumptions and unknowns labeled | — |
| IDP-09-044 | [ ] | P1 | 4 | Open | Test cross-environment deployment denial | Production inaccessible to dev-only grant | — |
| IDP-09-045 | [ ] | P0 | 4 | Open | Test secret redaction across error paths | Raw values absent from UI/logs | — |
| IDP-09-046 | [ ] | P0 | 4 | Open | Test deployment concurrent worker fencing | Duplicate execution prevented | — |
| IDP-09-047 | [ ] | P1 | 16 | Open | Add deployment browser golden path | Reviewed release to mock deployment and rollback | — |
| IDP-09-048 | [ ] | P1 | 4 | Open | Document infrastructure and secret SOP | Provision, rotate, recover and audit steps | — |
| IDP-09-049 | [ ] | P0 | 8 | External blocked | Validate AWS staging deployment | Actual cloud resources and health evidence | Live required; fixture implemented (console/fixtures/external-acceptance.json) |
| IDP-09-050 | [ ] | P0 | 4 | External blocked | Verify real Infisical rotation/sync | Provider version and application reconciliation | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-09-051 | [ ] | P0 | 4 | External blocked | Verify production observability backend | Real scoped metrics, logs and traces | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-10 — Engineering scorecards, security, CI and acceptance

**Ownership:** quality-contracts, quality-core, testing, backend-quality, frontend-quality, security, observability. **Original milestones:** 9,19,21,22,23,24,25. **Baseline references:** 68c3a29; 418d7d0; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-10-001 | [x] | P1 | 2 | Closed | Run independent required unit/integration suite | Green baseline 68c3a29 recorded | 68c3a29 / documented baseline |
| IDP-10-002 | [x] | P1 | 2 | Closed | Run developer/customer browser acceptance | Green baseline evidence artifact | 68c3a29 / documented baseline |
| IDP-10-003 | [x] | P1 | 2 | Closed | Run browser identity acceptance | Green baseline session scenario | 68c3a29 / documented baseline |
| IDP-10-004 | [x] | P1 | 2 | Closed | Run generated application acceptance | Green baseline generated app suite | 68c3a29 / documented baseline |
| IDP-10-005 | [x] | P1 | 2 | Closed | Run mock payment and recovery acceptance | Green baseline fixture suite | 68c3a29 / documented baseline |
| IDP-10-006 | [x] | P1 | 2 | Closed | Run offline recovery acceptance | Green baseline fixture suite | 68c3a29 / documented baseline |
| IDP-10-007 | [x] | P1 | 2 | Closed | Run platform policy acceptance | Green baseline fixture suite | 68c3a29 / documented baseline |
| IDP-10-008 | [x] | P1 | 2 | Closed | Run local concurrency/isolation benchmark | Green baseline benchmark evidence | 68c3a29 / documented baseline |
| IDP-10-009 | [x] | P1 | 2 | Closed | Bind GitHub evidence to exact commit/run/attempt | Mismatched evidence rejected | 68c3a29 / documented baseline |
| IDP-10-010 | [x] | P1 | 2 | Closed | Parse bounded evidence manifest | Shared quality-contracts parser | 68c3a29 / documented baseline |
| IDP-10-011 | [ ] | P1 | 4 | Needs enhancement | Display security finding remediation lifecycle | Status controls delivered; current-head evidence needed | 68c3a29; 418d7d0; 54f454d |
| IDP-10-012 | [x] | P1 | 4 | Closed | Define scorecard metric schema | Metric, threshold, source, timestamp, scope | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-012 passed (15/15, equivalent Node test runner with InputError shim); bounded metric schema with fixed units, source/context, threshold and observation age; full HTTP/browser/live evidence integration unverified |
| IDP-10-013 | [x] | P1 | 4 | Closed | Add scorecard policy versioning | Changes reviewed and audited | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-013 passed (15/15, equivalent Node test runner with InputError shim); durable revision CAS, independent reviewer, exact policy digest, prior active policy preserved and audit middleware wired; full HTTP/browser/live evidence integration unverified |
| IDP-10-014 | [x] | P1 | 4 | Closed | Add per-project scorecard configuration | Authorized thresholds without gate bypass | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-014 passed (15/15, equivalent Node test runner with InputError shim); project/environment scoped advisory policy cannot alter release gates; full HTTP/browser/live evidence integration unverified |
| IDP-10-015 | [x] | P1 | 4 | Closed | Add missing-evidence status | Unknown never green | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-015 passed (15/15, equivalent Node test runner with InputError shim); missing exact-commit or zero-denominator measurements never pass; full HTTP/browser/live evidence integration unverified |
| IDP-10-016 | [x] | P1 | 4 | Closed | Add stale-evidence status | Evidence age and source visible | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-016 passed (15/15, equivalent Node test runner with InputError shim); observation age and attestation expiry yield stale/unknown; full HTTP/browser/live evidence integration unverified |
| IDP-10-017 | [x] | P1 | 4 | Closed | Add evidence artifact digest validation | Wrong digest rejected | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-017 passed (15/15, equivalent Node test runner with InputError shim); exact UTF-8 SHA-256 artifact verification and durable deduplication; full HTTP/browser/live evidence integration unverified |
| IDP-10-018 | [x] | P0 | 4 | Closed | Add signed provenance verifier | Trusted issuer/key and exact subject digest | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-018 passed (15/15, equivalent Node test runner with InputError shim); host-trusted Ed25519 signer, exact source/scope/commit and artifact hash; full HTTP/browser/live evidence integration unverified |
| IDP-10-019 | [x] | P1 | 4 | Closed | Add signature key rotation handling | Old valid attestations verifiable per policy | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-019 passed (15/15, equivalent Node test runner with InputError shim); key validity intervals, historical keys, fingerprint and revocation fences; full HTTP/browser/live evidence integration unverified |
| IDP-10-020 | [x] | P1 | 4 | Closed | Add attestation fixture generation | Deterministic signed and tampered samples | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-020 passed (15/15, equivalent Node test runner with InputError shim); reproducible test-only Ed25519 fixture, tamper denial; full HTTP/browser/live evidence integration unverified |
| IDP-10-021 | [ ] | P1 | 4 | Open | Add release evidence association | Artifact, release and exact commit bound | — |
| IDP-10-022 | [ ] | P1 | 4 | Open | Add CI run history pagination | Bounded authenticated repository queries | — |
| IDP-10-023 | [ ] | P1 | 4 | Open | Add failed-job diagnosis view | Sanitized failure summary without secrets | — |
| IDP-10-024 | [ ] | P1 | 4 | Open | Add CI retry eligibility view | No arbitrary workflow execution | — |
| IDP-10-025 | [ ] | P1 | 4 | Open | Add branch-protection evidence display | Required checks and observed status | — |
| IDP-10-026 | [ ] | P1 | 4 | Open | Add SAST result normalization | Severity and rule mapped across supported scanners | — |
| IDP-10-027 | [ ] | P1 | 4 | Open | Add dependency scan inventory | Package, advisory, version and remediation | — |
| IDP-10-028 | [ ] | P0 | 4 | Open | Add secret scanning result projection | Never render discovered secret | — |
| IDP-10-029 | [ ] | P1 | 4 | Open | Add container scan inventory | Image digest and vulnerability evidence | — |
| IDP-10-030 | [ ] | P1 | 4 | Open | Add IaC scan result projection | Resource, rule and severity | — |
| IDP-10-031 | [ ] | P1 | 4 | Open | Add DAST result projection | Redacted endpoint and finding category | — |
| IDP-10-032 | [ ] | P1 | 4 | Open | Add vulnerability assignment | Scoped owner and due date | — |
| IDP-10-033 | [ ] | P1 | 4 | Open | Add remediation proof association | Finding status separate from verified fix | — |
| IDP-10-034 | [ ] | P1 | 4 | Open | Add security exception workflow | Time-limited approval and reason | — |
| IDP-10-035 | [ ] | P1 | 4 | Open | Add exception expiry enforcement | Expired exception fails policy | — |
| IDP-10-036 | [ ] | P1 | 4 | Open | Add compliance control mapping | Evidence-linked control coverage | — |
| IDP-10-037 | [x] | P1 | 4 | Closed | Add coverage trend storage | Exact commit and suite scope preserved | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-037 passed (15/15, equivalent Node test runner with InputError shim); bounded persisted coverage trend by exact commit, source and suite context; full HTTP/browser/live evidence integration unverified |
| IDP-10-038 | [ ] | P1 | 4 | Open | Add test pass-rate trend chart | Failed and skipped tests separate | — |
| IDP-10-039 | [x] | P1 | 4 | Closed | Add performance trend storage | Fixture/environment and measurement recorded | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-039 passed (15/15, equivalent Node test runner with InputError shim); performance measurements preserve commit, environment and fixture context; full HTTP/browser/live evidence integration unverified |
| IDP-10-040 | [x] | P1 | 4 | Closed | Add regression threshold evaluator | Compare comparable measurements only | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-040 passed (15/15, equivalent Node test runner with InputError shim); comparable source/context metric regression with direction-aware approved threshold; full HTTP/browser/live evidence integration unverified |
| IDP-10-041 | [ ] | P1 | 4 | Open | Add accessibility scorecard | Automated checks and manual review evidence | — |
| IDP-10-042 | [ ] | P2 | 4 | Open | Add dependency freshness score | Known versions and unknown status | — |
| IDP-10-043 | [x] | P1 | 4 | Closed | Add scorecard export | Source-bound evidence and policy revision | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-043 passed (15/15, equivalent Node test runner with InputError shim); scope-bound advisory report export with active policy revision, observation digest and export checksum; full HTTP/browser/live evidence integration unverified |
| IDP-10-044 | [ ] | P1 | 4 | Open | Add project-level scorecard dashboard | Filter project, release, environment and date | — |
| IDP-10-045 | [x] | P0 | 4 | Closed | Test forged/expired evidence | Reject invalid signature and stale claim | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-045 passed (15/15, equivalent Node test runner with InputError shim); forged, expired, future and out-of-key-window claims denied; full HTTP/browser/live evidence integration unverified |
| IDP-10-046 | [ ] | P1 | 4 | Open | Test scanner provider outage | Unknown not successful | — |
| IDP-10-047 | [x] | P1 | 4 | Closed | Test viewer and cross-project evidence denial | Repository scope enforced | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-047 passed (15/15, equivalent Node test runner with InputError shim); service-level viewer read-only and foreign project/environment denial; HTTP grant test added, unexecuted; full HTTP/browser/live evidence integration unverified |
| IDP-10-048 | [ ] | P1 | 8 | Open | Add scorecard browser acceptance | Green, failed, missing and stale scenarios | — |
| IDP-10-049 | [ ] | P1 | 4 | Open | Add release acceptance checklist generator | All required current-head gates listed | — |
| IDP-10-050 | [ ] | P0 | 4 | Open | Add CI artifact upload failure recovery | Preserve gate and retry supported artifact path | — |
| IDP-10-051 | [x] | P1 | 4 | Closed | Add task tracker consistency check | IDs, status, effort and HTML match | 7ad5f23; CI 47521013804; CI format-and-lint job 145677155555 (generator --check) |
| IDP-10-052 | [ ] | P1 | 4 | Open | Document evidence and score recalculation SOP | No historical run used as current certification | — |
| IDP-10-053 | [ ] | P0 | 4 | External blocked | Verify real signed build provenance | Independent trusted attestation validated | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-10-054 | [ ] | P0 | 4 | External blocked | Verify staging load and security gates | Measured environment acceptance recorded | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-11 — Adapter marketplace, plugins, search, AI and integration reliability

**Ownership:** adapters, catalog, utils, plugins, search, ai, sdk. **Original milestones:** 8,10,14,19,20,21,23,24,25. **Baseline references:** 059bf4e; docs/CONSOLE_CONTROL_PLANE.md.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-11-001 | [ ] | P1 | 4 | Needs enhancement | Display integration metadata inventory | Canonical SAAS-146 CRUD delivered; full provider setup missing | 059bf4e; docs/CONSOLE_CONTROL_PLANE.md |
| IDP-11-002 | [x] | P1 | 2 | Closed | Render canonical adapter setup contract | Required host bindings listed | 68c3a29 / documented baseline |
| IDP-11-003 | [x] | P1 | 2 | Closed | Deny raw adapter binding values | Host reference syntax validated | 68c3a29 / documented baseline |
| IDP-11-004 | [x] | P1 | 2 | Closed | Export adapter setup plan | Explicit unverified state recorded | 68c3a29 / documented baseline |
| IDP-11-005 | [x] | P1 | 4 | Closed | Define trusted adapter version catalog | Package, version, category and capability IDs | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-005 passed (16/16, equivalent Node test runner with InputError shim); canonical installed package/version and catalog export checks; 22 adapter-owned entries; factory capability identifiers; planned cannot configure; full HTTP/browser/live provider integration unverified |
| IDP-11-006 | [x] | P1 | 4 | Closed | Add adapter compatibility constraints | Unsupported runtime/version rejected | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-006 passed (16/16, equivalent Node test runner with InputError shim); exact installed version and Node runtime validation; incompatible runtime/version denied; full HTTP/browser/live provider integration unverified |
| IDP-11-007 | [x] | P1 | 4 | Closed | Add provider configuration schema registry | Required fields and secret references defined | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-007 passed (16/16, equivalent Node test runner with InputError shim); exact required binding keys including dotted names; only env/host references, raw URL/credential denied; full HTTP/browser/live provider integration unverified |
| IDP-11-008 | [x] | P1 | 4 | Closed | Add adapter configuration draft lifecycle | Revision-fenced metadata and validation | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-008 passed (16/16, equivalent Node test runner with InputError shim); durable revision-fenced draft metadata; restart and stale revision regression; full HTTP/browser/live provider integration unverified |
| IDP-11-009 | [x] | P1 | 4 | Closed | Add independent adapter activation approval | Exact reviewed config digest | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-009 passed (16/16, equivalent Node test runner with InputError shim); independent reviewer, exact scoped configuration digest, active revision retained during draft editing; full HTTP/browser/live provider integration unverified |
| IDP-11-010 | [x] | P1 | 4 | Closed | Add host secret reference resolver contract | No raw secret sent to console | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-010 passed (16/16, equivalent Node test runner with InputError shim); trusted host resolver receives exact scope and opaque references, returns authorization decision only; full HTTP/browser/live provider integration unverified |
| IDP-11-011 | [x] | P1 | 4 | Closed | Add provider connectivity probe contract | Fixed endpoint, timeout and sanitized result | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-011 passed (16/16, equivalent Node test runner with InputError shim); host-owned read-only probe, canonical adapter runtime timeout and concurrency bounds, sanitized results; full HTTP/browser/live provider integration unverified |
| IDP-11-012 | [x] | P1 | 4 | Closed | Add mock probe responses | Healthy, unavailable, unauthorized and timeout fixtures | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-012 passed (16/16, equivalent Node test runner with InputError shim); explicit fixture mode healthy, unavailable, unauthorized, actual abort-driven timeout; full HTTP/browser/live provider integration unverified |
| IDP-11-013 | [x] | P1 | 4 | Closed | Add diagnostics history | Bounded timestamped observations | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-013 passed (16/16, equivalent Node test runner with InputError shim); persistent scoped observations with 200-record retention, 50-row pages, timestamp and request correlation; full HTTP/browser/live provider integration unverified |
| IDP-11-014 | [x] | P1 | 4 | Closed | Add provider health freshness rules | Stale status unknown | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-014 passed (16/16, equivalent Node test runner with InputError shim); exact freshness boundary and active-revision evidence fencing; stale or incompatible evidence unknown; full HTTP/browser/live provider integration unverified |
| IDP-11-015 | [x] | P1 | 4 | Closed | Add provider capability matrix | Actual supported actions distinguished from planned | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-015 passed (16/16, equivalent Node test runner with InputError shim); canonical implemented factory and capability identifiers, scope limitations and verification status; planned entries separately labeled; no provider action certification; full HTTP/browser/live provider integration unverified |
| IDP-11-016 | [x] | P1 | 4 | Closed | Add adapter activation state | Configured, active, degraded, revoked states | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-016 passed (16/16, equivalent Node test runner with InputError shim); unconfigured/configured/active/degraded/revoked state projection; healthy fixture explicitly labeled, prior revision fenced; full HTTP/browser/live provider integration unverified |
| IDP-11-017 | [ ] | P1 | 4 | Open | Add adapter deactivation workflow | New requests blocked after revoke | — |
| IDP-11-018 | [ ] | P1 | 4 | Open | Add adapter replacement preview | Affected integrations and dependencies listed | — |
| IDP-11-019 | [ ] | P1 | 4 | Open | Add adapter configuration rollback | Restore prior validated revision | — |
| IDP-11-020 | [ ] | P1 | 4 | Open | Add provider circuit breaker integration | Fail-fast and bounded half-open probes | — |
| IDP-11-021 | [ ] | P1 | 4 | Open | Add retry policy editor | Safe capped retry/backoff config | — |
| IDP-11-022 | [ ] | P1 | 4 | Open | Add failover configuration | Explicit compatible secondary provider | — |
| IDP-11-023 | [ ] | P1 | 4 | Open | Add failover fixture tests | Primary outage routes only permitted actions | — |
| IDP-11-024 | [ ] | P1 | 4 | Open | Add integration request correlation | Sanitized request ID and outcome | — |
| IDP-11-025 | [ ] | P1 | 4 | Open | Add provider latency and error summaries | Bounded metric windows | — |
| IDP-11-026 | [ ] | P1 | 4 | Open | Add rate-limit diagnostics | Provider quota and retry-after surfaced | — |
| IDP-11-027 | [x] | P2 | 4 | Closed | Add adapter audit export | Scope, config revision and decisions | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-027 passed (16/16, equivalent Node test runner with InputError shim); scope-bound paginated immutable audit export with actor, revision and decision; references excluded; full HTTP/browser/live provider integration unverified |
| IDP-11-028 | [x] | P2 | 4 | Closed | Add marketplace search and categories | Filter implementation and verification state | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-028 passed (16/16, equivalent Node test runner with InputError shim); combined query/category/implementation/verification filters, planned entries cannot configure; full HTTP/browser/live provider integration unverified |
| IDP-11-029 | [ ] | P1 | 4 | Open | Add plugin manifest review | Trusted allowlisted plugin and version | — |
| IDP-11-030 | [ ] | P1 | 4 | Open | Add plugin activation/revocation UI | Canonical plugin lifecycle, no arbitrary code | — |
| IDP-11-031 | [ ] | P1 | 4 | Open | Add plugin compatibility and dependency checks | Unsafe version combination denied | — |
| IDP-11-032 | [ ] | P1 | 4 | Open | Add plugin activation audit history | Actor and exact version retained | — |
| IDP-11-033 | [ ] | P1 | 4 | Open | Add search index inventory | Scope, freshness and provider state | — |
| IDP-11-034 | [ ] | P1 | 4 | Open | Add search index creation/rebuild request | Authorized registered index only | — |
| IDP-11-035 | [ ] | P1 | 4 | Open | Add search rebuild progress | Bounded status with retry and failure | — |
| IDP-11-036 | [ ] | P1 | 4 | Open | Add search query playground | Tenant filter and result limit enforced | — |
| IDP-11-037 | [ ] | P1 | 4 | Open | Add search diagnostics fixture | Empty, stale and provider error states | — |
| IDP-11-038 | [ ] | P1 | 4 | Open | Add AI model catalog filtering | Configured provider/model and availability | — |
| IDP-11-039 | [ ] | P1 | 4 | Open | Add AI usage and latency dashboards | Token counts and scoped cost estimates | — |
| IDP-11-040 | [ ] | P1 | 4 | Open | Add AI budget revision management | Existing budget policy and CAS | — |
| IDP-11-041 | [ ] | P1 | 4 | Open | Add AI request timeout/failure fixture | Conservative reconciliation and no false charge | — |
| IDP-11-042 | [ ] | P1 | 4 | Open | Add AI provider failover rules | Compatible model and approved budget | — |
| IDP-11-043 | [ ] | P1 | 4 | Open | Add AI guardrail configuration preview | Canonical policy and explicit review | — |
| IDP-11-044 | [ ] | P1 | 4 | Open | Test adapter cross-tenant config access | Foreign project/tenant denied | — |
| IDP-11-045 | [x] | P1 | 4 | Closed | Test secret reference error redaction | No secret value in failures | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-045 passed (16/16, equivalent Node test runner with InputError shim); raw resolver/probe error strings never included in returned observations or audit; full HTTP/browser/live provider integration unverified |
| IDP-11-046 | [ ] | P1 | 4 | Open | Test revoked provider and plugin denial | Subsequent actions blocked | — |
| IDP-11-047 | [ ] | P1 | 16 | Open | Add adapter lifecycle browser acceptance | Configure mock, activate, fail, recover, revoke | — |
| IDP-11-048 | [ ] | P1 | 4 | Open | Document adapter onboarding SOP | Version, secret refs, diagnostics and acceptance | — |
| IDP-11-049 | [ ] | P0 | 8 | External blocked | Verify selected real adapters | Credentials and provider contract outcomes recorded | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## IDP-12 — SaaS operations, billing, communication, governance and customer portal

**Ownership:** sdk, billing, entitlements, metering, notifications, webhooks, workflows, storage, governance, reporting, support, realtime, offline. **Original milestones:** 10,11,12,13,14,15,21,22,23,24,25. **Baseline references:** 68c3a29; 059bf4e; dc8f0f4; 54f454d.

| Task ID | Check | Priority | Effort (h) | Status | Engineering task | Acceptance / definition of done | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| IDP-12-001 | [x] | P1 | 2 | Closed | Expose fixed tenant operational inventory | Registry-driven authorization tests passed | 68c3a29 / documented baseline |
| IDP-12-002 | [x] | P1 | 2 | Closed | Display billing usage and remaining quota | Canonical projected inventory | 68c3a29 / documented baseline |
| IDP-12-003 | [x] | P1 | 2 | Closed | Edit explicit entitlement with CAS | Authorized revision-fenced mutation | 68c3a29 / documented baseline |
| IDP-12-004 | [x] | P1 | 2 | Closed | Edit quota with expected revision | Stale quota mutation denied | 68c3a29 / documented baseline |
| IDP-12-005 | [ ] | P1 | 4 | Partial | Create billing plans via SAAS-034 | Plan creation delivered; full plan lifecycle missing | 68c3a29; 059bf4e; dc8f0f4; 54f454d |
| IDP-12-006 | [ ] | P1 | 4 | Partial | Create coupons via SAAS-045 | Coupon creation delivered; lifecycle acceptance missing | 68c3a29; 059bf4e; dc8f0f4; 54f454d |
| IDP-12-007 | [ ] | P1 | 4 | Open | Add plan update/versioning policy | Existing subscriptions retain agreed plan | — |
| IDP-12-008 | [ ] | P1 | 4 | Open | Add plan archival preflight | Active subscriptions and mappings checked | — |
| IDP-12-009 | [ ] | P1 | 4 | Open | Add plan entitlement mapping UI | Canonical features and effective date validated | — |
| IDP-12-010 | [ ] | P1 | 4 | Open | Add expiring entitlement override | Expiry and audit recorded | — |
| IDP-12-011 | [ ] | P1 | 4 | Open | Add subscription quote preview | Amount, proration and expiry shown | — |
| IDP-12-012 | [ ] | P1 | 4 | Open | Add subscription change approval | Quote digest and expected state verified | — |
| IDP-12-013 | [ ] | P1 | 4 | Open | Add subscription cancellation/reactivation | Canonical legal transitions enforced | — |
| IDP-12-014 | [ ] | P1 | 4 | Open | Add provider subscription reconciliation | Verified provider event drives state | — |
| IDP-12-015 | [ ] | P1 | 4 | Open | Add invoice detail and download | Tenant scope and redacted billing data | — |
| IDP-12-016 | [ ] | P1 | 4 | Open | Add invoice status reconciliation | Provider mismatch visible | — |
| IDP-12-017 | [ ] | P1 | 4 | Open | Add refund initiation review | Amount, payment reference and approval validated | — |
| IDP-12-018 | [ ] | P0 | 4 | Open | Add refund idempotency test | Duplicate request cannot double refund | — |
| IDP-12-019 | [ ] | P0 | 4 | Open | Add verified refund webhook handling | Signed event and exact payment correlation | — |
| IDP-12-020 | [ ] | P1 | 4 | Open | Add metering usage trends | Window, unit and overage breakdown | — |
| IDP-12-021 | [ ] | P1 | 4 | Open | Add usage event deduplication test | Duplicate event counted once | — |
| IDP-12-022 | [ ] | P1 | 4 | Open | Add quota exhaustion simulation | Write denied or overage handled by policy | — |
| IDP-12-023 | [ ] | P1 | 4 | Open | Add billing mock payment failure flow | Pending/failed/recovered states distinguished | — |
| IDP-12-024 | [ ] | P0 | 4 | External blocked | Verify real payment provider reconciliation | Live signed webhook and settlement evidence | Live required; fixture implemented (console/fixtures/external-acceptance.json) |
| IDP-12-025 | [ ] | P1 | 4 | Partial | Manage notification template metadata | SAAS-076 create/update/delete delivered | 68c3a29; 059bf4e; dc8f0f4; 54f454d |
| IDP-12-026 | [ ] | P1 | 4 | Needs enhancement | Add notification template preview | Canonical rendering with fixture variables | Documented existing workspace; exact extension not verified |
| IDP-12-027 | [ ] | P1 | 4 | Open | Add notification template versioning | Published revision immutable | — |
| IDP-12-028 | [ ] | P1 | 4 | Open | Add notification channel configuration | Host references and approved channel types | — |
| IDP-12-029 | [ ] | P1 | 4 | Open | Add channel activation approval | Exact revision and independent review | — |
| IDP-12-030 | [ ] | P1 | 4 | Open | Add recipient preferences UI | Existing preferences capability scoped | — |
| IDP-12-031 | [ ] | P1 | 4 | Open | Add delivery attempt details | Redacted receipt and retry status | — |
| IDP-12-032 | [ ] | P1 | 4 | Open | Add notification retry action | Registered handler and idempotency enforced | — |
| IDP-12-033 | [ ] | P1 | 4 | Open | Add dead-letter queue workspace | Bounded failed delivery inventory | — |
| IDP-12-034 | [ ] | P1 | 4 | Open | Add notification mock delivery provider | Success, bounce and timeout scenarios | — |
| IDP-12-035 | [ ] | P1 | 4 | Open | Add notification retry regression | No duplicate recipient delivery | — |
| IDP-12-036 | [ ] | P0 | 4 | External blocked | Verify live notification delivery | Provider receipt and target recipient evidence | Live required; fixture implemented (console/fixtures/external-acceptance.json) |
| IDP-12-037 | [x] | P0 | 2 | Closed | Show verified webhook receipt inventory | Existing scoped metadata projection | 68c3a29 / documented baseline |
| IDP-12-038 | [ ] | P1 | 4 | Open | Add webhook endpoint registration | HTTPS endpoint allowlist and SSRF protection | — |
| IDP-12-039 | [ ] | P1 | 4 | Open | Add webhook secret rotation reference | One-time secret or host reference only | — |
| IDP-12-040 | [ ] | P1 | 4 | Open | Add webhook event subscription editor | Registered event types validated | — |
| IDP-12-041 | [ ] | P1 | 4 | Open | Add webhook endpoint disable action | Future delivery blocked | — |
| IDP-12-042 | [ ] | P1 | 4 | Open | Add webhook delivery attempts view | Bounded sanitized metadata | — |
| IDP-12-043 | [ ] | P1 | 4 | Open | Add webhook replay approval | Verified event ID and replay idempotency | — |
| IDP-12-044 | [ ] | P0 | 4 | Open | Add webhook signature failure fixture | Invalid signature denied | — |
| IDP-12-045 | [ ] | P1 | 4 | Open | Add webhook replay duplication test | Same event cannot repeat side effect | — |
| IDP-12-046 | [ ] | P0 | 4 | External blocked | Verify real webhook delivery | External receiver confirms signed delivery | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-12-047 | [ ] | P1 | 4 | Partial | Manage registered report scheduling | Schedule/reschedule/cancel code delivered | 68c3a29; 059bf4e; dc8f0f4; 54f454d |
| IDP-12-048 | [ ] | P1 | 4 | Open | Add workflow template registry | Approved workflow type and input schema | — |
| IDP-12-049 | [ ] | P1 | 4 | Open | Add workflow draft and version review | Exact definition and approval | — |
| IDP-12-050 | [ ] | P1 | 4 | Needs enhancement | Add workflow execution request | Canonical workflow engine and scoped actor | Documented existing workspace; exact extension not verified |
| IDP-12-051 | [ ] | P1 | 4 | Open | Add workflow run timeline | Steps, retry, failure and duration visible | — |
| IDP-12-052 | [ ] | P1 | 4 | Open | Add workflow cancellation/recovery | Safe state transitions and lease handling | — |
| IDP-12-053 | [ ] | P0 | 4 | Open | Add workflow retry idempotency fixture | Completed steps not reexecuted | — |
| IDP-12-054 | [ ] | P1 | 4 | Open | Add workflow approval inbox | Independent authorized reviewer | — |
| IDP-12-055 | [ ] | P1 | 4 | Open | Add report snapshot download verification | Snapshot digest and scope checked | — |
| IDP-12-056 | [ ] | P1 | 4 | Open | Add report delivery configuration | Approved destination references only | — |
| IDP-12-057 | [ ] | P1 | 4 | Open | Add report scheduling browser test | Create, reschedule, cancel and verify snapshot | — |
| IDP-12-058 | [x] | P1 | 4 | Closed | Page storage at provider level | S3-compatible bounded inventory code delivered | 7ad5f23; CI 47521013804; tests/provider-adapters.test.mjs; tests/console-operations.test.mjs (opaque scoped pagination) |
| IDP-12-059 | [x] | P1 | 4 | Closed | Filter storage by domain | Documents/reports/attachments/exports added | 7ad5f23; CI 47521013804; tests/console-operations.test.mjs (storage domain filtering) |
| IDP-12-060 | [x] | P1 | 4 | Closed | Export domain metadata in batches | 100-record cursor exports delivered | 7ad5f23; CI 47521013804; tests/console-operations.test.mjs (10050 records per domain, projection and scope) |
| IDP-12-061 | [ ] | P0 | 4 | Open | Add stable storage cursor key configuration | Restart/replica continuation supported | — |
| IDP-12-062 | [ ] | P1 | 4 | Open | Add storage upload request UI | Approved key, content type and size limits | — |
| IDP-12-063 | [ ] | P1 | 4 | Open | Add signed upload authorization | Scoped expiring URL and provider policy | — |
| IDP-12-064 | [ ] | P1 | 4 | Open | Add download authorization flow | Object-level read and short-lived link | — |
| IDP-12-065 | [ ] | P1 | 4 | Open | Add storage metadata editing | Validated fields and expected version | — |
| IDP-12-066 | [ ] | P1 | 4 | Open | Add storage usage accounting | Tenant/domain bytes and object count tracked | — |
| IDP-12-067 | [ ] | P0 | 4 | Open | Add storage quota enforcement | Concurrent uploads cannot exceed reservation | — |
| IDP-12-068 | [ ] | P1 | 4 | Open | Add storage quota reservation recovery | Failed upload releases reserved capacity | — |
| IDP-12-069 | [ ] | P1 | 4 | Needs enhancement | Add storage usage dashboard | Bounded domain aggregates and freshness | Documented existing workspace; exact extension not verified |
| IDP-12-070 | [ ] | P1 | 4 | Open | Add object delete proposal | Exact key and version with reason | — |
| IDP-12-071 | [ ] | P0 | 4 | Open | Add independent object delete approval | Legal hold and retention rechecked | — |
| IDP-12-072 | [ ] | P1 | 4 | Open | Add delete execution fencing | Version drift aborts destructive action | — |
| IDP-12-073 | [ ] | P1 | 4 | Open | Add deletion reconciliation | Provider response and object absence verified | — |
| IDP-12-074 | [ ] | P0 | 4 | Open | Add legal hold lifecycle UI | Authorized hold/release and audit | — |
| IDP-12-075 | [ ] | P1 | 4 | Open | Add retention policy preview | Exact affected snapshot and scope | — |
| IDP-12-076 | [ ] | P1 | 4 | Open | Add retention approval acceptance | Reviewer separation and stale snapshot denial | — |
| IDP-12-077 | [ ] | P1 | 4 | Open | Add large-domain export manifest | Batch sequence and digest integrity | — |
| IDP-12-078 | [ ] | P1 | 4 | Open | Add domain export restart/recovery | Resume without skipping or leaking records | — |
| IDP-12-079 | [ ] | P1 | 4 | Open | Add storage failure fixtures | Timeout, missing object, changed version and denial | — |
| IDP-12-080 | [ ] | P1 | 4 | Open | Test concurrent storage quota writes | Atomic reservations and rollback | — |
| IDP-12-081 | [ ] | P0 | 4 | Open | Test object deletion under legal hold | Provider delete not called | — |
| IDP-12-082 | [ ] | P1 | 4 | Open | Test large provider inventory traversal | More than 10,000 objects per domain | — |
| IDP-12-083 | [ ] | P0 | 4 | External blocked | Verify real S3/MinIO provider pagination and deletion | Actual version, permission and quota evidence | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |
| IDP-12-084 | [x] | P1 | 2 | Closed | Provide separate customer authentication boundary | Customer cannot reuse operator credentials | 68c3a29 / documented baseline |
| IDP-12-085 | [x] | P1 | 2 | Closed | Save customer preferences with revision | Scope and stale update tested | 68c3a29 / documented baseline |
| IDP-12-086 | [x] | P1 | 2 | Closed | Create and withdraw customer support request | Idempotency and tenant isolation tested | 68c3a29 / documented baseline |
| IDP-12-087 | [ ] | P1 | 4 | Open | Add customer team member directory | Tenant members only with scoped pagination | — |
| IDP-12-088 | [ ] | P1 | 4 | Open | Add customer invite and revoke controls | Canonical membership permissions | — |
| IDP-12-089 | [ ] | P1 | 4 | Open | Add customer subscription overview | Own plan and billing status only | — |
| IDP-12-090 | [ ] | P1 | 4 | Open | Add customer subscription change request | Quote and verified runtime action | — |
| IDP-12-091 | [ ] | P1 | 4 | Open | Add customer invoice downloads | Own tenant and authorized file only | — |
| IDP-12-092 | [ ] | P1 | 4 | Open | Add customer integration settings | Allowed metadata and no raw secrets | — |
| IDP-12-093 | [ ] | P1 | 4 | Open | Add customer audit history projection | Own actions only and redacted metadata | — |
| IDP-12-094 | [ ] | P1 | 4 | Open | Add support ticket assignment | Authorized assignee and revision | — |
| IDP-12-095 | [ ] | P1 | 4 | Open | Add support ticket comments | Tenant/actor scope and bounded content | — |
| IDP-12-096 | [ ] | P1 | 4 | Open | Add support SLA policy and escalation | Time windows and registered escalation action | — |
| IDP-12-097 | [ ] | P1 | 4 | Open | Add support ticket customer-visible status | Internal notes excluded | — |
| IDP-12-098 | [ ] | P1 | 4 | Open | Add realtime presence aggregate dashboard | No individual private session leakage | — |
| IDP-12-099 | [ ] | P1 | 4 | Open | Add realtime connection diagnostics | Bounded counts and disconnect reasons | — |
| IDP-12-100 | [ ] | P1 | 4 | Open | Add collaboration conflict diagnostics | Scoped conflict metadata | — |
| IDP-12-101 | [ ] | P1 | 4 | Open | Add offline sync health workspace | Pending retries and failure counts | — |
| IDP-12-102 | [ ] | P1 | 4 | Open | Add offline replay diagnostics | Idempotency and ordering evidence | — |
| IDP-12-103 | [ ] | P1 | 4 | Open | Add offline conflict resolution preview | Explicit review, no silent overwrite | — |
| IDP-12-104 | [ ] | P1 | 4 | Open | Add offline failure recovery browser scenario | Deterministic replay and conflict recovery | — |
| IDP-12-105 | [ ] | P0 | 4 | Open | Test customer/console identity boundary | Operator and customer audiences cannot interchange | — |
| IDP-12-106 | [ ] | P1 | 4 | Open | Test customer billing and team isolation | Foreign tenant reads and writes denied | — |
| IDP-12-107 | [ ] | P1 | 16 | Open | Add customer self-service browser journey | Preferences, team, billing and support paths | — |
| IDP-12-108 | [ ] | P1 | 4 | Open | Add SaaS operations runbook | Billing, delivery, workflow, storage and customer recovery | — |
| IDP-12-109 | [ ] | P0 | 4 | External blocked | Verify live customer runtime integrations | Real membership, billing and support evidence | Live required; fixture implemented (verification pending) (console/fixtures/external-acceptance.json) |

## Status history (append-only)

| Date | Task ID | Previous | New | Actor / change | Evidence |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | ALL | — | Baseline initialized | Planning decomposition: 668 tasks; historical evidence retained, new code unverified | 54f454d; 68c3a29; 3e8eb82 |
| 2026-12-05 | BASELINE | Initial classification | Refined classification | Baseline classification refined: optional improvements moved to P2; existing capabilities needing expansion distinguished from missing code; larger work estimates increased. No new closures. | See Git diff of this commit; 67 task rows revised |
| 2026-12-05 | EXTERNAL-21 | External blocked | External blocked | Added console-local fixture coverage mapping; live acceptance unchanged | 8546d55; console/fixtures/external-acceptance.json |
| 2026-12-05 | IDP-05-055 | External blocked | External blocked | Local snapshot and restore fixture submitted; live destination still required | console/fixtures/database.test.mjs |
| 2026-12-05 | IDP-05-053 | External blocked | External blocked | Local TLS fixture submitted; production ingress and cookie/proxy acceptance remain | console/fixtures/tls.test.mjs |
| 2026-12-05 | EXTERNAL-21 | External blocked | External blocked | Submitted focused fixture extensions for the 13 partial paths; live acceptance unchanged | 847fa76; 817a32d; console/fixtures/external-acceptance.json |
| 2026-12-05 | IDP-10-051 | Open | Verification pending | Required PR CI now checks canonical tracker and generated HTML | .github/workflows/ci.yml; generator --check |

| 2026-12-05 | IDP-01-005 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-software-releases.test.mjs; console/fixtures/operations.test.mjs |
| 2026-12-05 | IDP-02-009 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs (deterministic bytes) |
| 2026-12-05 | IDP-02-010 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs (per-file digest) |
| 2026-12-05 | IDP-02-020 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; bounded semantic version validation and negative tests; fresh CI pending |
| 2026-12-05 | IDP-02-028 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; transactional revision event history and HTTP tests; fresh CI pending |
| 2026-12-05 | IDP-02-029 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; bounded revision cursor and HTTP cursor tests; fresh CI pending |
| 2026-12-05 | IDP-02-041 | Open | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-software-releases.test.mjs (cross-project archive denial) |
| 2026-12-05 | IDP-02-042 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; tampered stored plan regression test; fresh CI pending |
| 2026-12-05 | IDP-02-043 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; restart persistence and identical archive test; fresh CI pending |
| 2026-12-05 | IDP-03-007 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-runtime-tenant.test.mjs; console/fixtures/operations.test.mjs |
| 2026-12-05 | IDP-03-010 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-runtime-tenant.test.mjs; console/fixtures/harness.test.mjs |
| 2026-12-05 | IDP-04-010 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (encrypted persistent store) |
| 2026-12-05 | IDP-04-011 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (atomic take and replay denial) |
| 2026-12-05 | IDP-04-012 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (two connections, key and scope denial) |
| 2026-12-05 | IDP-05-005 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs |
| 2026-12-05 | IDP-05-006 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (hashed ID and no plaintext) |
| 2026-12-05 | IDP-05-007 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (one-time take) |
| 2026-12-05 | IDP-05-008 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-browser-state.test.mjs (expiry and revocation) |
| 2026-12-05 | IDP-06-013 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs; tests/console-software-releases.test.mjs |
| 2026-12-05 | IDP-06-014 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/mcp-source-archive.test.mjs; console/fixtures/operations.test.mjs |
| 2026-12-05 | IDP-06-015 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; standard TAR extraction integration test; fresh CI pending |
| 2026-12-05 | IDP-06-016 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; extracted file digest round-trip test; fresh CI pending |
| 2026-12-05 | IDP-06-017 | Open | Verification pending | Evidence reconciliation / release engineering batch | f657bb8; byte/count/reserved path budget tests; fresh CI pending |
| 2026-12-05 | IDP-10-051 | Verification pending | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; CI format-and-lint job 145677155555 (generator --check) |
| 2026-12-05 | IDP-12-058 | Partial | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/provider-adapters.test.mjs; tests/console-operations.test.mjs (opaque scoped pagination) |
| 2026-12-05 | IDP-12-059 | Partial | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-operations.test.mjs (storage domain filtering) |
| 2026-12-05 | IDP-12-060 | Partial | Closed | Evidence reconciliation / release engineering batch | 7ad5f23; CI 47521013804; tests/console-operations.test.mjs (10050 records per domain, projection and scope) |

| 2026-12-05 | IDP-03-012 | Needs enhancement | Partial | Tenant runtime engineering batch | 99da467; host-bound provider transport, exact response scope, typed status validation; live host wiring not qualified; fresh CI pending |
| 2026-12-05 | IDP-03-013 | Open | Verification pending | Tenant runtime engineering batch | 99da467; SQLite-backed durable logical fixture with restart integration test; fresh CI pending |
| 2026-12-05 | IDP-03-017 | Open | Verification pending | Tenant runtime engineering batch | 99da467; explicit bounded host target registry and duplicate/unbound target tests; fresh CI pending |
| 2026-12-05 | IDP-03-018 | Open | Verification pending | Tenant runtime engineering batch | 99da467; response target comparison, strict metadata projection and malformed response tests; fresh CI pending |
| 2026-12-05 | IDP-03-019 | Open | Verification pending | Tenant runtime engineering batch | 99da467; bounded AbortSignal timeout and unknown-outcome response; fresh CI pending |
| 2026-12-05 | IDP-03-020 | Open | Verification pending | Tenant runtime engineering batch | 99da467; read-before-retry provisioning reconciliation and ambiguous write test; fresh CI pending |
| 2026-12-05 | IDP-03-045 | Open | Verification pending | Tenant runtime engineering batch | 99da467; same-input repeat and durable restart test; fresh CI pending |
| 2026-12-05 | IDP-03-048 | Open | Verification pending | Tenant runtime engineering batch | 99da467; prior successful scope/role regression plus bound-target test; fresh CI pending |

| 2026-12-05 | IDP-02-014 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (four component kinds, uniqueness and project scope) |
| 2026-12-05 | IDP-02-030 | Open | Partial | Catalog component engineering batch | 7e7a475; 3b60722; name/owner/kind/status filters implemented; verified team and version filter remain |
| 2026-12-05 | IDP-02-031 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (snapshot-bounded insert-stable pagination) |
| 2026-12-05 | IDP-02-032 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (existing project-local target validation and revision fence) |
| 2026-12-05 | IDP-02-033 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (recursive cycle denial and atomic rejection) |
| 2026-12-05 | IDP-02-034 | Open | Verification pending | Catalog component engineering batch | 7e7a475; 3b60722; catalog dependency API/UI and tests submitted; integrated browser/API acceptance not run (consumer view and reverse pagination) |
| 2026-12-05 | IDP-02-035 | Open | Verification pending | Catalog component engineering batch | 7e7a475; 3b60722; catalog dependency API/UI and tests submitted; integrated browser/API acceptance not run (archived risk tested in isolation; missing risk and UI verification remain) |
| 2026-12-05 | IDP-02-038 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (HTTPS-only URL and credentials/control-character denial) |
| 2026-12-05 | IDP-02-046 | Open | Closed | Catalog component engineering batch | 7e7a475; tests/console-catalog-components.test.mjs; isolated Node 22 SQLite acceptance, 6/6 passed; repository-wide suite not executed (103 records, 50/50/3 traversal, late insert and foreign project excluded) |

| 2026-12-05 | IDP-04-024 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 024 passed (16/16 total, Node test runner with InputError shim); durable team identity and owner metadata; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-025 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 025 passed (16/16 total, Node test runner with InputError shim); 50-row cursor traversal, membership and project/environment authorization; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-026 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 026 passed (16/16 total, Node test runner with InputError shim); expiring recipient-bound invitation, digest-only persistence; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-027 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 027 passed (16/16 total, Node test runner with InputError shim); accept/reject, foreign recipient denial and replay rejection; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-028 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 028 passed (16/16 total, Node test runner with InputError shim); pending invite revocation prevents redemption; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-029 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 029 passed (16/16 total, Node test runner with InputError shim); team membership and custom role map to existing Console grant ceiling; no project grant issuance; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-030 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 030 passed (16/16 total, Node test runner with InputError shim); last-owner guard and member-removal revision fence; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-031 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 031 passed (16/16 total, Node test runner with InputError shim); independent eligible target approval and stale revision denial; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-032 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 032 passed (16/16 total, Node test runner with InputError shim); bounded custom roles with explicit team-local permissions; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-033 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 033 passed (16/16 total, Node test runner with InputError shim); digest-fenced impact preview, revision conflict and append-only audit; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-034 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 034 passed (16/16 total, Node test runner with InputError shim); active assignment prevents archival; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-035 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 035 passed (16/16 total, Node test runner with InputError shim); assign/unassign lifecycle and delegated escalation denial; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-036 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 036 passed (16/16 total, Node test runner with InputError shim); explicit deny precedence for delegated permissions; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-037 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 037 passed (16/16 total, Node test runner with InputError shim); direct ceiling, inherited permissions and effective allow/deny explanation; HTTP/browser acceptance not executed |
| 2026-12-05 | IDP-04-046 | Open | Closed | Batch 1: developer team and team-local RBAC | This commit; developer-teams.ts blob 1a5cf1c; tests/console-developer-teams.test.mjs blob 212bd3f; isolated Node 22 SQLite case 046 passed (16/16 total, Node test runner with InputError shim); independent editor escalation regression; HTTP/browser acceptance not executed |

| 2026-12-05 | IDP-01-007 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-007 passed (18/18 total, Node test runner with InputError shim); application state machine and revision fencing; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-008 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-008 passed (18/18 total, Node test runner with InputError shim); durable application key survives release changes and reopen; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-009 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-009 passed (18/18 total, Node test runner with InputError shim); existing project team ownership and authorization; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-010 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-010 passed (18/18 total, Node test runner with InputError shim); bounded validated descriptions and tags; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-021 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-021 passed (18/18 total, Node test runner with InputError shim); project-local tenant and published release binding; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-023 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-023 passed (18/18 total, Node test runner with InputError shim); idempotent operation creation and mismatched request denial; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-024 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-024 passed (18/18 total, Node test runner with InputError shim); durable four-stage state and evidence across SQLite connections; host driver injection; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-025 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-025 passed (18/18 total, Node test runner with InputError shim); overlapping workers acquire only one active lease; expired lease fences late commit; provider-side idempotency remains required; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-026 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-026 passed (18/18 total, Node test runner with InputError shim); timeout preserves unknown outcome and rejects late completion; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-027 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-027 passed (18/18 total, Node test runner with InputError shim); permanent failure denies retry; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-028 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-028 passed (18/18 total, Node test runner with InputError shim); reconciliation and retry resume at failed stage with stable key; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-029 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-029 passed (18/18 total, Node test runner with InputError shim); cancel before provisioning; deny cancellation after side-effect stages begin; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-036 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-036 passed (18/18 total, Node test runner with InputError shim); project-filtered cursor with 50-row page limit; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-037 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-037 passed (18/18 total, Node test runner with InputError shim); bounded project-scoped name/tag search; HTTP/browser/live driver unverified |
| 2026-12-05 | IDP-01-043 | Open | Closed | Batch 2: application lifecycle and orchestration | This commit; application-lifecycle.ts blob e96d94b; tests/console-application-lifecycle.test.mjs blob 624d5b8; isolated Node 22 SQLite test IDP-01-043 passed (18/18 total, Node test runner with InputError shim); independent invalid transition and stale revision test; HTTP/browser/live driver unverified |

| 2026-12-05 | IDP-07-007 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 007 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); immutable v1 event names and allowlisted channel schema; full runtime/browser unverified |
| 2026-12-05 | IDP-07-008 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 008 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); schema registration rejects incompatible overrides and invalid enum payload; full runtime/browser unverified |
| 2026-12-05 | IDP-07-010 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 010 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); fixture-only deterministic seed with stable pseudonymous subjects and UTC timestamps; full runtime/browser unverified |
| 2026-12-05 | IDP-07-011 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 011 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); canonical Miner engine deduplicates concurrent identical ingestion and rejects conflicting event ID; full runtime/browser unverified |
| 2026-12-05 | IDP-07-012 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 012 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); 100-event / 64 KiB package batch limit and 4 KiB properties limit; full runtime/browser unverified |
| 2026-12-05 | IDP-07-013 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 013 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); unknown sensitive properties dropped before canonical persistence; no consent denied; full runtime/browser unverified |
| 2026-12-05 | IDP-07-014 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 014 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); sanitized accepted/duplicate/rejected counts and retryable error classification; full runtime/browser unverified |
| 2026-12-05 | IDP-07-016 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 016 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); private saved dashboard CRUD fenced by owner, tenant, project and environment; full runtime/browser unverified |
| 2026-12-05 | IDP-07-017 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 017 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); transactional revision-controlled update and delete; full runtime/browser unverified |
| 2026-12-05 | IDP-07-018 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 018 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); bounded unique allowlisted widget types; full runtime/browser unverified |
| 2026-12-05 | IDP-07-020 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 020 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); distinct active users over the last 24 hours of selected window; half-open UTC range; full runtime/browser unverified |
| 2026-12-05 | IDP-07-021 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 021 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); distinct 7- and 30-day active users with incomplete-window indicators; full runtime/browser unverified |
| 2026-12-05 | IDP-07-022 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 022 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); ordered signup-to-activation conversion with explicit denominator and empty-window null; full runtime/browser unverified |
| 2026-12-05 | IDP-07-026 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 026 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); UTC event-volume buckets with explicit zero days; full runtime/browser unverified |
| 2026-12-05 | IDP-07-047 | Open | Closed | Batch 3: product analytics and dashboards | This commit; product-analytics.ts blob b3cc88b; tests/product-analytics.test.mjs blob 06ac984; isolated Node 22 SQLite test 047 passed (16/16 total, Node test runner with exact canonical Miner engine/validation/order/types and transactional test store); concurrent stale dashboard updates: one success and one conflict; full runtime/browser unverified |

| 2026-12-05 | IDP-08-011 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-011 passed (16/16, equivalent Node test runner); host-registered owner label and audience-scoped public/private schema metadata; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-012 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-012 passed (16/16, equivalent Node test runner); immutable schema snapshot recorded with draft and read after SQLite reopen; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-013 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-013 passed (16/16, equivalent Node test runner); breaking field changes and stale schema approval rejected; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-015 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-015 passed (16/16, equivalent Node test runner); authorized bounded key-path search within selected stored revision; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-023 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-023 passed (16/16, equivalent Node test runner); bounded integer percentage and minimum-version checks using existing rollout evaluator; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-025 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-025 passed (16/16, equivalent Node test runner); read-only scoped fixture preview with validated rules and attributes; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-026 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-026 passed (16/16, equivalent Node test runner); explicit matching deny overrides allow and broad rollout; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-035 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-035 passed (16/16, equivalent Node test runner); native reader and opt-in fail-closed browser reader return safe default on offline revalidation; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-036 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-036 passed (16/16, equivalent Node test runner); conditional ETag request, exact refresh expiry, reset semantics; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-038 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-038 passed (16/16, equivalent Node test runner); 52 immutable published revisions traversed in pages of at most 25; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-040 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-040 passed (16/16, equivalent Node test runner); scope/digest/schema-validated snapshot import review without publishing; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-041 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-041 passed (16/16, equivalent Node test runner); secret-like field names and common credential patterns rejected before draft persistence; heuristic only; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-042 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-042 passed (16/16, equivalent Node test runner); overlapping approval and rollback attempts with explicit expected-published fence; single winner in transactional fixture; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-044 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-044 passed (16/16, equivalent Node test runner); stable subject allocation across restart with 100 deterministic fixture subjects; HTTP/browser/provider integration unverified |
| 2026-12-05 | IDP-08-045 | Open | Closed | Batch 4: configuration governance and rollout previews | This commit; tests/config-governance.test.mjs blob 22289e6; exact package blobs ce8087c/b561b7a/e0528d8; Node 22 SQLite local acceptance IDP-08-045 passed (16/16, equivalent Node test runner); foreign tenant/project/environment cannot preview stored private rollout; requires trusted host actor; HTTP/browser/provider integration unverified |

| 2026-12-05 | IDP-10-012 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-012 passed (15/15, equivalent Node test runner with InputError shim); bounded metric schema with fixed units, source/context, threshold and observation age; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-013 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-013 passed (15/15, equivalent Node test runner with InputError shim); durable revision CAS, independent reviewer, exact policy digest, prior active policy preserved and audit middleware wired; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-014 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-014 passed (15/15, equivalent Node test runner with InputError shim); project/environment scoped advisory policy cannot alter release gates; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-015 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-015 passed (15/15, equivalent Node test runner with InputError shim); missing exact-commit or zero-denominator measurements never pass; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-016 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-016 passed (15/15, equivalent Node test runner with InputError shim); observation age and attestation expiry yield stale/unknown; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-017 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-017 passed (15/15, equivalent Node test runner with InputError shim); exact UTF-8 SHA-256 artifact verification and durable deduplication; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-018 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-018 passed (15/15, equivalent Node test runner with InputError shim); host-trusted Ed25519 signer, exact source/scope/commit and artifact hash; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-019 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-019 passed (15/15, equivalent Node test runner with InputError shim); key validity intervals, historical keys, fingerprint and revocation fences; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-020 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-020 passed (15/15, equivalent Node test runner with InputError shim); reproducible test-only Ed25519 fixture, tamper denial; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-037 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-037 passed (15/15, equivalent Node test runner with InputError shim); bounded persisted coverage trend by exact commit, source and suite context; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-039 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-039 passed (15/15, equivalent Node test runner with InputError shim); performance measurements preserve commit, environment and fixture context; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-040 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-040 passed (15/15, equivalent Node test runner with InputError shim); comparable source/context metric regression with direction-aware approved threshold; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-043 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-043 passed (15/15, equivalent Node test runner with InputError shim); scope-bound advisory report export with active policy revision, observation digest and export checksum; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-045 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-045 passed (15/15, equivalent Node test runner with InputError shim); forged, expired, future and out-of-key-window claims denied; full HTTP/browser/live evidence integration unverified |
| 2026-12-05 | IDP-10-047 | Open | Closed | Batch 5: quality scorecards and signed evidence | This commit; scorecards.ts blob 7d57622; tests/console-scorecards.test.mjs blob fb229ed; exact quality parser blob 92da759; Node 22 SQLite isolated acceptance IDP-10-047 passed (15/15, equivalent Node test runner with InputError shim); service-level viewer read-only and foreign project/environment denial; HTTP grant test added, unexecuted; full HTTP/browser/live evidence integration unverified |

| 2026-12-05 | IDP-11-005 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-005 passed (16/16, equivalent Node test runner with InputError shim); canonical installed package/version and catalog export checks; 22 adapter-owned entries; factory capability identifiers; planned cannot configure; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-006 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-006 passed (16/16, equivalent Node test runner with InputError shim); exact installed version and Node runtime validation; incompatible runtime/version denied; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-007 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-007 passed (16/16, equivalent Node test runner with InputError shim); exact required binding keys including dotted names; only env/host references, raw URL/credential denied; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-008 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-008 passed (16/16, equivalent Node test runner with InputError shim); durable revision-fenced draft metadata; restart and stale revision regression; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-009 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-009 passed (16/16, equivalent Node test runner with InputError shim); independent reviewer, exact scoped configuration digest, active revision retained during draft editing; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-010 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-010 passed (16/16, equivalent Node test runner with InputError shim); trusted host resolver receives exact scope and opaque references, returns authorization decision only; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-011 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-011 passed (16/16, equivalent Node test runner with InputError shim); host-owned read-only probe, canonical adapter runtime timeout and concurrency bounds, sanitized results; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-012 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-012 passed (16/16, equivalent Node test runner with InputError shim); explicit fixture mode healthy, unavailable, unauthorized, actual abort-driven timeout; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-013 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-013 passed (16/16, equivalent Node test runner with InputError shim); persistent scoped observations with 200-record retention, 50-row pages, timestamp and request correlation; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-014 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-014 passed (16/16, equivalent Node test runner with InputError shim); exact freshness boundary and active-revision evidence fencing; stale or incompatible evidence unknown; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-015 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-015 passed (16/16, equivalent Node test runner with InputError shim); canonical implemented factory and capability identifiers, scope limitations and verification status; planned entries separately labeled; no provider action certification; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-016 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-016 passed (16/16, equivalent Node test runner with InputError shim); unconfigured/configured/active/degraded/revoked state projection; healthy fixture explicitly labeled, prior revision fenced; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-027 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-027 passed (16/16, equivalent Node test runner with InputError shim); scope-bound paginated immutable audit export with actor, revision and decision; references excluded; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-028 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-028 passed (16/16, equivalent Node test runner with InputError shim); combined query/category/implementation/verification filters, planned entries cannot configure; full HTTP/browser/live provider integration unverified |
| 2026-12-05 | IDP-11-045 | Open | Closed | Batch 6: managed adapter governance and diagnostics | This commit; adapter-governance.ts blob 786bd97; adapter-probe-fixture.ts blob 74b397f; tests/console-adapter-governance.test.mjs blob f12b438; exact canonical runtime blob 4040505; Node 22 SQLite local acceptance IDP-11-045 passed (16/16, equivalent Node test runner with InputError shim); raw resolver/probe error strings never included in returned observations or audit; full HTTP/browser/live provider integration unverified |

Append one row for each real status transition; bulk changes may reference a reviewed list of exact IDs in the commit. Never overwrite previous history rows. Git history is the authoritative revision history.
