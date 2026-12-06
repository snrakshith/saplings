# Console batch 28 — implementation evidence

Scope: IDP-10-011, IDP-10-021 through IDP-10-034. No CI workflow changes.

## Implementation

- CI evidence: host-configured authenticated repository, bounded history (20 rows, at most 10 pages), exact-run/attempt binding, ordinal diagnostics, advisory retry eligibility without execution. Classic required checks and effective ruleset required status checks are merged by context and app identity; commit statuses cannot satisfy an app-pinned requirement. Unknown visibility, duplicate observations, unmodeled required workflows and head changes fail closed. This is an advisory view, not GitHub's own merge decision.
- Scanner inventory: SARIF/CodeQL and Semgrep JSON, Trivy dependency/container JSON, Gitleaks array (count-only), Checkov JSON, ZAP JSON. Secret scanner contents are not sent by the browser; server projection ignores all provider fields. Other scanner metadata is bounded and unverified.
- Security workspace: project/environment scope, registered team assignment, revision fencing, status transitions and actor history, independently approved time-limited exceptions. Existing tenant-runtime findings are accessible via the same readiness workspace using the canonical scoped service endpoints and existing transition/history components. A separate runtime operator token is required; runtime and project scanner records are not silently synchronized.
- Remediation proof: an optional independently signed finding-specific assertion binds original and later scan receipts and exact commits. Unsigned associations stay unverified. Revocation, expiry, signature failure and reopening invalidate verification. The lifecycle epoch prevents replay of an old signed fix after reopening. Recorded status is separate from verified proof.
- Release provenance: authenticated GitHub run/commit/artifact association plus optional independently signed assertion of exact release revision, source digest, repository, run, commit and artifact digest. Changed revision, archive, expiry and revoked keys invalidate current provenance. Downloaded artifact contents are still not independently verified by the console.

## Host trust and signing contract

Use existing SAPLINGS_CONSOLE_SCORECARD_KEYS host registry with distinct Ed25519 keys whose source is security-remediation or release-provenance. The host provisions public keys, validity intervals and revocation; private keys remain outside the console. Only sign after independent inspection by the trusted producer. Do not sign unverified imports simply because they were uploaded.

The canonical UTF-8 JSON payload is:
`JSON.stringify(['saplings-security-attestation-v1', purpose, project, environment, binding, keyId, observedAt, expiresAt])`

For security-remediation, binding is:
`['fixed', findingId, proofEpoch, kind, originalScanId, originalCommit, originalScanDigest, laterScanId, laterCommit, laterScanDigest]`

For release-provenance, binding is:
`['release-source', releaseId, releaseRevision, releaseSourceDigest, repository, run, commit, artifactId, artifactDigest]`

Submit {keyId, observedAt, expiresAt, signature} as the optional attestation JSON, where timestamps are epoch milliseconds, and signature is unpadded base64url Ed25519. Secret scan digests are opaque receipts, never hashes of secret bytes. The signed assertion must attest the specific fix; absence of findings alone is insufficient.

## Verification boundary

Focused regression suites: console/test/batch-28-github-evidence.mjs, console/test/batch-28-security-evidence.mjs, console/test/batch-28-attestation.test.mjs. Run after building console: `node --test console/test/batch-28-*.mjs`. Existing GitHub evidence fixture expectations updated for ordinal diagnostics. Isolated verification on Node 22.16.0: security-attestation.ts (Git blob 92a8967fe22cbc1bd899d7e5f5adc5dd6ebca51d) and input.ts (2ad20b7f71d3ae59e21659f9660bee73348fc22e) were copied with exact blob hashes and transpiled using TypeScript 5.8.3. Six standalone cases passed: valid signature, forgery, project/environment/finding substitution, wrong purpose, expired/future/extra fields, and revocation/rotation/expiry. No full repository build/typecheck/browser or integration acceptance was executed in the connector-only environment. No task is claimed closed; canonical checklist remains verification pending until reproducible acceptance exists. Pinned batch assignment is unchanged.
