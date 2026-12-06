# Console batch 28 — implementation evidence

Scope: IDP-10-011, IDP-10-021 through IDP-10-034. No changes to CI workflows.

- CI evidence: host-configured authenticated repository, bounded history (20 rows, at most 10 pages), exact-run/attempt binding, sanitized ordinal job/step diagnostics, advisory retry eligibility (no execution endpoint), branch required-context observation. Branch rulesets, app-specific check requirements and provider retention/permission decisions are not certified.
- Scanner inventory: SARIF/CodeQL and Semgrep JSON, Trivy dependency/container JSON, Gitleaks array (count-only), Checkov JSON, ZAP JSON. The UI never sends secret scanner contents; server secret projection ignores all supplied fields. Other scanner fields are bounded metadata, not authenticated evidence.
- Security workspace: environment/project scope, registered team assignment, revision fencing, status transitions and actor history, independently approved expiring exceptions. Later scan association is explicitly unverified; it does not assert a fix.
- Release evidence: admin associates an authenticated run/commit and current artifact digest with a stored release revision and source digest. Source-to-commit relationship and downloaded artifact contents are explicitly unverified.
- Existing tenant-runtime security remediation remains unchanged; scanner inventory is project/environment scoped. Integration of these two lifecycles and verification against the existing runtime controls remain outstanding.

## Verification

Added focused Node tests in console/test/batch-28-github-evidence.mjs and console/test/batch-28-security-evidence.mjs. Run after building console: `node --test console/test/batch-28-*.mjs`. Tests and full typecheck/browser acceptance were not executed in the connector-only environment. No task is claimed closed. The pinned batch assignment file is intentionally unchanged.
