# Batch 11 — application golden path and project governance

Source: canonical Batch 11 (15 P0 tasks). This commit adds a scoped SQLite governance store, reviewed-artifact wizard, API and Console surface, and stage recovery projection. Original application orchestration is reused.

## Evidence

Six pure isolated checks executed against exact helper bodies with only TypeScript annotations removed in the execution environment: catalog version match, incompatible version, missing package, summary, target key, invalid URL. All six passed. Independent SQLite/Vitest scenarios are included in tests/console-batch-11.test.mjs but not executed here. No full build, browser, or live provider acceptance; canonical task statuses are unchanged.

## Dependencies and limitations

- Existing projects are migrated lazily into governance metadata. Initial ownership assignment is explicit admin action to a current project team owner. Project ownership is governance authority, not a change to existing global grants. Transfers require a different admin, with current owner and revision fencing.
- Archive is deliberately conservative: tenants, active application operations, non-cancelled deployments, previously deployed resources and discovery-managed projects block archival. HTTP mutations and selected durable writes are fenced; full external side-effect/ingress coverage is not certified.
- Wizard pins an approved Batch 9 template version to the exact published software release digest. The Batch 9 registry must be populated through its existing integration; this change does not activate Batch 9's separate patch. Package selections must exactly match reviewed manifests and installed versions (workspace references allowed, other ranges need review). Custom generation and template migration are separate.
- Host-configured deployment targets are populated from the existing Kubernetes bindings. No arbitrary endpoints accepted. Partially completed reviewed drafts can be saved without a target; execution requires a configured and authorized target and unchanged source. The host execution driver receives pinned wizard metadata. Live provider execution remains external acceptance.
- Stage failure recovery is persisted as a safe, explicit plan and projected to the timeline. Compensation is proposed, never automatically dispatched. UI/browser tests and a full typecheck remain necessary.
