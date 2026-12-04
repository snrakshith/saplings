# Reusable security automation

Generate standalone source and container workflows with `createBundledDevSecOpsPlan` from `@saplings/infra/assets`. Write them into a new reviewed project directory. The repository and generated Starter share this directory's report checker.

| Stage | Tool | Gate |
| --- | --- | --- |
| SAST | CodeQL | High-severity or error-level SARIF findings fail |
| SCA | Trivy filesystem and npm/pnpm audit | High/critical findings fail |
| Secrets | Gitleaks | Scanner failure blocks |
| IaC | Trivy configuration | High/critical findings fail |
| Containers | Trivy image scan | High/critical findings fail |
| SBOM | Trivy CycloneDX | Evidence for the scanned image |
| DAST | OWASP ZAP | High-risk findings or incomplete target evidence fail |

CodeQL use depends on repository eligibility. Trivy, Gitleaks and ZAP are open-source tools. Semgrep CE and Checkov are additional options, not required duplicates in the default workflow. The generated container profile requires an application Dockerfile with port 3000 and a /health endpoint. Configure SAPLINGS_ZAP_IMAGE to a reviewed immutable ZAP digest. Run on disposable runners only; no production credentials or external targets.

Use branch protection and required checks, short-lived CI credentials, approved deployment environments and immutable image promotion. Never turn off a gate merely to pass CI. Review advisories against actual runtime and record any genuine exception with an owner, scope, expiry and remediation; the supplied gate implements no exception bypass.

The prior API runtime scan reported Debian 12 system-package vulnerabilities without fixed versions. The Debian 13 follow-up scan also reported unfixed high-severity OS findings. The Starter API now uses official Node 26.13.1 Alpine 3.23 for both build and runtime. Rebuild and rescan, verify musl dependency compatibility and run the durable application journey before release. An OS change is not proof of remediation.
