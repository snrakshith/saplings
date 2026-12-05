# Batch 11 — application golden path and project governance

Source: canonical Batch 11 (15 P0 tasks). This commit adds a scoped SQLite governance store, reviewed-artifact wizard, API and Console surface, and stage recovery projection. Original application orchestration is reused.

## Evidence

**20/20 independent Node 22 SQLite scenarios passed, zero failures.** Eight scenarios are in `tests/console-batch-11.test.mjs`; twelve additional scenarios are in `tests/console-batch-11-core.test.mjs`. The exact committed TypeScript source was copied to an isolated directory and checked against Git blob hashes, then transpiled with TypeScript and tested using Node's test runner (only test-runner and local source import paths adapted). Fixtures use adjacent SQLite schemas and a deterministic driver, not a live provider. Six additional pure helper checks passed. Strict isolated TypeScript checking of the two server modules and input helper passed with a minimal Project contract stub. Full monorepo typecheck, Vitest invocation, HTTP and browser acceptance and live provider verification were not run; repository checkout and pnpm were unavailable in the execution environment. No workflow changes.

Implementation: `17c33182`, `88d5067a`. Verified source blobs: batch-11 `b6c8c3dbd6d7ba5d86336c2132c48397c7838170`, application-lifecycle (type-only progress signature correction) `24ca55afdbeb43af0c464a8e960d7aa7ae16f1bf`, input `2ad20b7f71d3ae59e21659f9660bee73348fc22e`. In a complete workspace reproduce with `pnpm exec vitest run tests/console-batch-11.test.mjs tests/console-batch-11-core.test.mjs`.

## Task disposition

| Task | Status | Evidence / remaining scope |
| --- | --- | --- |
| IDP-01-006 | Verification pending | SQLite draft reloaded across connections; browser reload acceptance outstanding. |
| IDP-01-011 | Closed | Scoped tenant and deployment dependency preview verified. |
| IDP-01-012 | Closed | Revision CAS, audit immutability, active-deployment denial and cross-connection archive fencing verified. |
| IDP-01-013 | Closed | Restore preserves project ID and rejects stale revisions. |
| IDP-01-014 | Closed | Transfer request persists exact current and proposed owners. |
| IDP-01-015 | Closed | Independent administrator approval enforced; requester and replay denied. |
| IDP-01-016 | Closed | Approved template version and exact artifact are immutable in the persisted wizard; registry fixture used. |
| IDP-01-017 | Closed | Selected package IDs must match reviewed manifest and installed catalog. |
| IDP-01-018 | Partial | Missing packages and incompatible installed versions rejected with reasons; cross-package compatibility rules and dependency combinations remain. |
| IDP-01-019 | Verification pending | Review summary returns file count, commands and packages; browser rendering acceptance outstanding. |
| IDP-01-020 | Closed | Published source digest pinned; modified source and wrong digest rejected; registry fixture used. |
| IDP-01-022 | Closed | Host target scope and configuration rechecked at execution; arbitrary URLs and foreign targets rejected. |
| IDP-01-030 | Closed | Failed provision persists explicit safe compensation and recovery instructions; deterministic driver used. |
| IDP-01-031 | Verification pending | Persisted operation progress projected to timeline; browser state rendering acceptance outstanding. |
| IDP-01-032 | Verification pending | Sanitized stage error and next action projected; browser display acceptance outstanding. |

Ten narrow engineering closures, four verification pending and one partial. Closure is not a production or end-to-end acceptance claim.

## Dependencies and limitations

- Existing projects are migrated lazily into governance metadata. Initial ownership assignment is explicit admin action to a current project team owner. Project ownership is governance authority, not a change to existing global grants. Transfers require a different admin, with current owner and revision fencing.
- Archive is deliberately conservative: tenants, active application operations, non-cancelled deployments, previously deployed resources and discovery-managed projects block archival. HTTP mutations and selected durable writes are fenced; full external side-effect/ingress coverage is not certified.
- Wizard pins an approved Batch 9 template version to the exact published software release digest. The Batch 9 registry must be populated through its existing integration; this change does not activate Batch 9's separate patch. Package selections must exactly match reviewed manifests and installed versions (workspace references allowed, other ranges need review). Custom generation and template migration are separate.
- Host-configured deployment targets are populated from the existing Kubernetes bindings. No arbitrary endpoints accepted. Partially completed reviewed drafts can be saved without a target; execution requires a configured and authorized target and unchanged source. The host execution driver receives pinned wizard metadata. Live provider execution remains external acceptance.
- Stage failure recovery is persisted as a safe, explicit plan and projected to the timeline. Compensation is proposed, never automatically dispatched. UI/browser tests and a full typecheck remain necessary.
