# Batch 13 — release governance acceptance

Base 0e3116de49e5c595f175a9baa5d6067e4a709755. Scope: exactly Batch 13 (15 IDs). No workflow or canonical tracker changes.

## Implementation
- Extend existing release store with additive SQLite metadata and append-only governance events; no parallel catalog.
- Require project-local registered owner team; trusted host maps project/component to GitHub immutable repository ID and exact commit. Independent current team owner reviews the proposed association.
- Store archive SHA-256 identity when source plan is created, verify it on read and publish, reject missing legacy sources. Historical stored sources without bound archive ID remain downloadable with digest checking but cannot publish without reviewed migration.
- Signed provenance is Ed25519 verification against configured public keys, not a claim that unsigned generated source is signed. Unsigned releases are explicitly labeled and may publish when other checks pass.
- Private drafts are hidden from unauthorized project viewers in list, history, source and preflight. Operators/admins are reviewers; author/team owner access is allowed. Existing project/environment middleware remains required.
- Rejection/reopen, preflight, supersession/deprecation preserve release history with revision CAS. Published predecessor remains queryable.
- Host configuration: SAPLINGS_CONSOLE_RELEASE_REPOSITORIES JSON array of {project,component,id,name}; SAPLINGS_CONSOLE_RELEASE_GITHUB_TOKEN server credential; optional SAPLINGS_CONSOLE_RELEASE_SIGNING_KEYS JSON map of key ID to Ed25519 public PEM. Unconfigured source resolution fails closed. Sign canonical JSON from provenanceStatement; no private key is stored in Console.
- Browser exposes controls and checks; the repository review and signing interaction uses native prompts. Deprecation replacement version is resolved server-side even if not on the current page. The canonical signing statement is exposed in preflight; keys remain host-configured.

## Executed evidence
14 independent policy/browser-helper cases passed in connector JS isolate, with TypeScript annotations removed. Browser helper used a deterministic fixture decoder and injected digest (not actual WebCrypto). Repository cannot be cloned from runtime (DNS unavailable), so Vitest, real browser, actual SQLite/HTTP, cryptographic integration and TS typechecking were not executed. Additional committed native tests cover those acceptance paths; no unverified row is closed.

- PASS — IDP-02-011 archive mismatch prevents verified bytes
- PASS — IDP-02-013 owner must exist
- PASS — IDP-02-015 repository identity is exact and validated
- PASS — IDP-02-016 independent owner review
- PASS — IDP-02-017 exact immutable commit only
- PASS — IDP-02-018 artifact identity must match archive digest
- PASS — IDP-02-019 provenance binds release repository commit and artifact
- PASS — IDP-02-020 bounded semantic version grammar
- PASS — IDP-02-021 channels distinguish draft stable prerelease
- PASS — IDP-02-022 private draft not visible to unrelated reader
- PASS — IDP-02-023 publish preflight fails on missing or changed owner evidence
- PASS — IDP-02-024 rejection reason is bounded and blocks publish
- PASS — IDP-02-025 supersession is same component and published previous
- PASS — IDP-02-026 deprecation requires direct published successor

## Remaining verification
- IDP-02-012 legacy missing-source regression exists in previous branch and added native integration test; not executed here.
- Run workspace build and pnpm exec vitest run tests/console-release-batch13.test.mjs tests/console-software-releases.test.mjs tests/console-release-persistence.test.mjs console/fixtures/operations.test.mjs.
- Run Console typecheck and real browser tampered archive negative test. Verify actual host-configured GitHub repository response and Ed25519 signature with a test key; no live credential used.
- Shared release store/routes, scoped operator policy, release UI and affected fixture/tests changed on the isolated branch. Coordinate with Batch 14/other release work before merging. Review other call sites requiring registered teams and repository preflight. Do not count closure until native integration tests pass.

Follow-up review: legacy metadata upsert, cross-page replacement-version projection, and an independent trusted-admin repository proposal path for owner-authored drafts are implemented. Added a native test for that path; native execution remains pending.
