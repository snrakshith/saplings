# Console infrastructure and secrets SOP

## Scope and ownership

Platform administrators own the host configuration and credentials. Project editors propose deployments; an independent operator approves and executes. Operations bindings also require explicit actor and secret-reference grants. Production changes require the organization’s separate change process and verified MFA for enterprise sensitive mutations. Never put secret values, raw provider logs, bearer tokens or cloud credentials in the browser, source code, issues, screenshots or evidence.

## Provision

1. Verify project, environment, workload namespace and name, tenant ownership, resource budget, immutable image digest and approved release. Validate environment isolation.
2. Use the existing console infrastructure and Infisical planners to generate manifests. Review the namespace, service account, machine identity reference and restricted access. Have a platform administrator provision these resources using the approved infrastructure process.
3. Configure existing host deployment and Infisical status bindings. Configure the optional operations host via SAPLINGS_CONSOLE_INFRASTRUCTURE_OPERATIONS and SAPLINGS_CONSOLE_INFRASTRUCTURE_OPERATIONS_TOKEN. Keep both settings server-side and inject the token through the host secret manager. Use a dedicated HTTPS endpoint and least-privilege service identity.
4. A binding contains target (project, environment, namespace, name), tenant, references (opaque aliases), readers and rotators (exact operator IDs). Bind exactly one tenant to each workload; never use a shared workload binding to claim tenant-specific isolation. The actor must also have console project/environment authorization. Separate environment credentials and rotate them independently.
5. Inspect the target, review the deployment diff, propose, obtain separate operator approval, then execute. Check actual health and drift; no mock result authorizes a production change.

## Operations provider contract

The console makes a bounded JSON POST to a fixed host-configured HTTPS endpoint using its dedicated host credential. No redirects. Request fields are action, target, tenant, actor and parameters. The host must independently authorize actor, scope and reference; never trust a browser-provided endpoint, tenant or provider credential. The response includes status (ok or stale), exact target and tenant; unknown or invalid responses fail closed. Use authenticated infrastructure data sources; keep provider mutations transactional and durable. Do not implement arbitrary PromQL/LogQL forwarding or return secret values.

- secret-evidence / rotate-secret: reference, numeric version, UTC checkedAt, rotatedAt (UTC or null), state (healthy/stale/unavailable). Rotation receives expected revision; perform atomic compare-and-set, return stale on mismatch. Maintain provider audit evidence, never return secret material. A successful rotation increments version. Unavailable observations and observations older than five minutes are not healthy.
- logs: from/to ISO UTC, level, numeric offset and limit (1–100). Return scoped items with at, level, code, correlationId (32 hex), target and tenant plus next offset or null. Use deterministic ordering and stable filtering, no raw log messages. Supported event codes: request-complete, request-failed, deployment, rollback, service-degraded, service-recovered.
- trace: correlationId; return exact matching correlationId and scoped spans with code, at and durationMs. Deny mismatched tenants. Do not return arbitrary attributes.
- metrics: availability, error-rate or latency-p95, bounded UTC window (maximum 24 hours). Return metric and points (at and value). Availability/error rate are percentages, latency is milliseconds. No free-form queries.
- slo / configure-slo: metric, threshold, source (prometheus), windowMinutes (1–1440), revision. The host owns durable compare-and-set updates and audit history. Availability is a minimum, error-rate and latency are maxima.
- incidents: bounded UTC window and scoped event items; correlate deployment and alert events with a common correlation ID.
- cost: monthlyEstimate in USD, hours and replicas; estimates exclude transfer, taxes and discounts. Treat as a preview, not a bill.

## Rotate, recover and audit

1. Inspect reference access policy and current evidence. Review the exact reference, expected version, change ticket and dependent workloads. Confirm the independent host authorization and recovery strategy.
2. Submit rotation once. On stale revision, refresh evidence and review again. On timeout or unavailable response, do not retry blindly: reconcile the provider audit and observed version first. Provider errors must never print or expose secret data.
3. Verify provider version and Kubernetes synchronization separately. A synchronized Kubernetes Secret alone does not prove upstream rotation. Check dependent workloads and alerts; if degraded, follow the incident process and use provider-approved recovery (do not restore a compromised credential).
4. For deployment rollback, propose the previously deployed immutable image from the deployment history; obtain separate approval and execute. Verify image, readiness, metrics and drift. If state is uncertain, reconcile against the actual provider before further mutations.
5. Record actor, project/environment/tenant/workload, reference alias, revision, timestamps, change ticket, outcome and correlation ID in the authorized audit system. Keep metadata under the retention policy, access-controlled and encrypted. Do not attach secret values or raw provider errors.
6. Escalate unbound targets, authorization failures, unavailable telemetry, ambiguous rotations and repeated degradation to the platform/on-call owner. Live integration and retention remain host responsibilities.
