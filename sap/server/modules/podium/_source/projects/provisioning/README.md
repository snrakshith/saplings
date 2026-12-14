# Self-service provisioning: operator notes

This module consumes the existing three application category templates; never edit the template directory to repair provisioning. Production startup defaults to no live provider. Explicit sandbox activation is available only after independent qualification.

## Preview and simulation

- Configure `SAPLINGS_CONSOLE_PROJECT_OWNERS` as a JSON array of owner names. It is only an allowlist, not proof of GitHub authorization.
- Set `SAPLINGS_CONSOLE_MOCK_PROJECT_PROVISIONING=1` to enable simulation. Open Project onboarding as a console admin, select an existing template, enter project and repository metadata, review the source manifest and run the simulation. No remote resources or active project are created.
- Review artifacts expire after 15 minutes; re-review rather than bypassing a stale digest.

## Live provider contract (sandbox only)

The app factory accepts a provider instance and per-category snapshot digest qualification map. The GitHub App adapter requires organization installation, all-repository scope, and administration, contents and workflows write permissions. This is high-impact access: use a dedicated sandbox organization and separate app, with no production repository access. Keep the private key in a host-managed secret, not in the console DB, frontend, repository, request or logs. Do not enable native startup configuration until mandatory qualification, provider tests and security review pass. The snapshot digest approval is not itself an attestation; require independent clean install/build/test, secret scan and workflow policy evidence.

The startup configuration is documented in [the master tracker](../../../../../docs/project-self-serve.md), increment 6. Set the mock flag for local development; the full mock pipeline uses the same stage engine with separate SQLite SCM, operation and registration tables. Keep live mode off until a dedicated sandbox organization, secret reference, exact snapshot digest and independent release evidence are approved. Setting the flags is not proof of readiness.

## Recovery

| State | Operator action |
| --- | --- |
| Queued, create | Advance or cancel before side effects. Cancellation releases the project/destination reservation and preserves history. |
| Queued, later stage | Inspect the recorded repository/commit and advance only when intended. |
| Running | May be active or stranded; do not replay. Inspect host logs and remote evidence. Restarting does not clear the state. |
| Reconciliation required, create/publish/govern | Do not retry or adopt a repo automatically. Record the immutable repo ID, branch tip, provider audit evidence and operation ID; escalate. |
| Reconciliation required, verify/register | Requeue only via the authorized retry route after backoff, at most three attempts; remote source and policy are rechecked before registration. |
| Succeeded | Inspect persisted catalog provenance and repository; CI and deployment readiness are separate. |

If installation authorization expires or is revoked, disable the provider at the host, rotate the private key through the secret manager, confirm the organization/installation/permissions, and retain all existing operation records. Do not reset unknown remote outcomes on credential rotation. For collision or permission errors before an actual remote write can be proven, record the provider response class and escalate rather than retrying the mutation. Read-only reconciliation is implemented for a persisted immutable repository receipt, exact candidate commit and verified policy. A create without a receipt stays quarantined; no name-based adoption or blind write retry.

Never delete, transfer, force-push or change visibility as compensation. An unknown create with no receipt remains quarantined; a matching name/description alone is not ownership proof.

## Diagnostics and tests

Admin-scoped GET /api/project-provisioning/diagnostics exposes operation state counts and oldest queue age, without source files or credentials. Treat long-running or reconciliation-required records as operator incidents. Provider call counters, latency histograms and spans reuse @saplings/observability; the wizard displays actor-scoped queue and alert indicators. External exporter/alert delivery and runtime trace verification remain pending.

After building workspace dependencies: `pnpm --filter @saplings/console build`, then `pnpm --filter @saplings/console test:project-self-service`. Tests must pass in a clean checkout before any live host enablement. Live qualification additionally requires explicit isolated GitHub sandbox approval and independent remote read-back. Never count fake provider results as live evidence.

## Worker and retention

`SAPLINGS_CONSOLE_PROJECT_BACKGROUND_LIVE=1` additionally requires the approved live provider and stable host admin credential. Local-admin approvals expire after ten minutes and are digest/destination bound; rotate the host credential to revoke them. SSO still uses fresh per-stage authorization. Expired previews/grants are purged by maintenance, terminal success/cancellation clears source bytes, uncertain operations retain reviewed bytes, and append-only events plus operation history are kept for audit. Capacity is deliberately bounded; do not delete receipts to free capacity without a separately reviewed retention policy.

CI refresh is an explicit POST; GET reads the stored observation only. Availability inspection is read-only and a 404 never establishes global name availability.

Browser acceptance: `pnpm --filter @saplings/console test:project-self-service:browser`. Use the existing CLI/MCP standalone qualification command and isolated security scan; neither a mock run nor a local scan is a live release attestation.

## Governance and operational metrics

Set SAPLINGS_CONSOLE_PROJECT_REQUIRE_CODEOWNERS=1 only when the existing category output contains a valid CODEOWNERS file. Preview and execution enforce presence using GitHub file precedence; the provider requires code-owner review in branch protection and verifies GitHub CODEOWNERS errors. No template is modified. Missing assets remain blockers. Existing project catalog refresh resolves successful provisioned bindings through the configured App, checks repository ID and commit, and refreshes the existing evidence table. Unrelated components retain the original host evidence resolver. Provider authorization or identity failure never falls back to a different repository.

OpenTelemetry uses the existing configured OTLP exporter. Metrics: console.provisioning.operations (mode/state), console.provisioning.queue.oldest_age (mode, ms), console.provisioning.retained_attempts (mode/kind: retry, uncertain, governance_uncertain), provider.calls and provider.duration. Gauges describe retained durable history, not monotonic lifetime totals. Queue age >300000 ms, nonzero reconciliation_required and increasing governance_uncertain counts warrant investigation. No actor, repository, digest, secret or source-content labels. Configure the existing collector and alert delivery separately; runtime exporter evidence remains pending.

### Independent qualification evidence

Native live activation also requires SAPLINGS_CONSOLE_PROJECT_SECURITY_EVIDENCE_FILE (host-managed JSON, not group/world writable, maximum 256 KiB) and SAPLINGS_CONSOLE_PROJECT_SECURITY_TRUST_KEYS (dedicated release-provenance Ed25519 public-key configuration using the existing SecurityAttestations contract). The independent release operator supplies signed category records containing category, snapshotDigest, checks (exact required GitHub check contexts), scans (one passed report SHA-256 receipt for each of sast, sca, secrets, iac, container), and attestation (keyId, observedAt, expiresAt, signature). Use qualificationBinding and securityAttestationPayload with purpose release-provenance, project project-self-service:<category>, environment shared. Binding includes CODEOWNERS policy. Sign only after independent checks actually pass; do not invent receipt hashes. If an existing template lacks a mandatory scan, it stays disabled. Trust keys and evidence are loaded at startup; restart with revoked keys to revoke approvals, and expiry is checked on every stage. This gate verifies signed statements, not the underlying external scanner execution; approval of the independent signer and real reports remain go-live prerequisites. It is template-snapshot qualification, not a claim about a generated repository's later CI or deployment.

## Deferred live qualification

See [the parked-items register](../../../../../docs/project-self-serve-parked.md) for the two deferred sandbox tasks. The regression runner is `pnpm --filter @saplings/console qualify:project-self-service:regression`; execute in a clean disposable checkout with dependencies and browser binaries. Its JSON output is commit-bound local test evidence, not release approval.

### Alert delivery and acceptance

The existing host maintenance cycle now observes queue-age, reconciliation, governance-uncertainty and storage-read alerts. It emits bounded structured firing/resolved transitions through the shared logger (no scope or source identifiers); a failed database read raises a storage alert rather than clearing existing alerts. The OTLP gauge `console.provisioning.alert.active` exports mode/kind and 0/1 through the existing collector. Configure your collector/alert routing to notify platform operations on firing and resolution; actual production sink delivery is an environment qualification step. The local telemetry acceptance fixture uses the real NodeSDK HTTP/JSON exporter and a disposable loopback receiver to check trace parentage, metric payloads, alert transitions and redaction. No external endpoint is needed. The complete suite also includes all-stage crash recovery and registered-project browser handoff.
