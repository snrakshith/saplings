# Infrastructure capability production readiness

The shared package is the owner of reusable infrastructure contracts. Console, templates and MCP are consumers. A rendered plan, mock run, or successful build is not a production approval.

| Priority | Workstream | Engineering state | Release acceptance |
| --- | --- | --- | --- |
| P0 | Workload validation/rendering | Implemented | Kubernetes admission and runtime smoke |
| P0 | Environment and scoped target contracts | Implemented | Project/environment authorization regression; live cluster isolation qualification |
| P0 | Approval and lifecycle | SDK implementation | Local console routes, operator scope and SQLite history; qualify multi-host authorization, worker fencing and crash recovery |
| P0 | Provider abstraction | SDK implementation and bounded Node kubectl runner | Contract and real staging Kubernetes tests |
| P0 | State persistence | PostgreSQL CAS and atomic history | Real concurrent PostgreSQL, migration, backup/restore and recovery tests |
| P0 | AWS remote state | Backend renderer and state bootstrap root | AWS provisioning, IAM and recovery qualification |
| P0 | AWS infrastructure | Nine reusable modules; opt-in VM/object storage and budget; independently composed identity | Static CI, staging plan/apply; greenfield only |
| P0 | Helm | Package-owned durable and quality charts; release asset API | Rendered parity and live staging acceptance |
| P1 | Rollback | Approved rollback and observed previous-state recovery | Live failure, rollback and irreversible migration drills |
| P1 | Disaster recovery | Suspended logical backup CronJob and restore drill scripts | Off-cluster retention, scheduled restore and RPO/RTO evidence |
| P1 | Networking and ingress | cert-manager, ExternalDNS and selected controller ingress plan | Controller installation, DNS ownership, CNI enforcement, TLS and egress rules |
| P1 | Drift | Bounded scheduled inventory, local persistent latest evidence, approval-based remediation | Distributed scheduler, undeclared resource inventory and live drift drills |
| P1 | Secrets | Native Infisical v2, same-namespace identity, reload opt-in, optional external provider | Install reviewed operator, configure machine identities, actual upstream rotation and reload drill |
| P1 | Observability | Telemetry stack values/locked render, console planner, ServiceMonitor and alert renderer | Live chart compatibility, network isolation, S3 retention, alert delivery and failover |
| P1 | DevSecOps | Shared source/container profiles (CodeQL, Trivy, Gitleaks, ZAP, SBOM) and canonical evidence checker | Generated workflow acceptance, resolve existing findings and verify staging gates |
| P2 | Cost and multi-cloud | Supplied-rate estimate, AWS account budget module and provider contract | AWS pricing data, notification delivery and additional providers |

## Gate before enabling live execution

- Verify frozen install, formatting, typecheck, unit, browser, packaging and DevSecOps workflows.
- Provision a disposable environment with isolated AWS account and private Kubernetes namespace; qualify state encryption, locking, IAM and recovery.
- Verify plan/approval identity separation, stale revision conflicts, concurrent requests, provider failure and audit evidence.
- Qualify live rollout, rollback, network policy, health probes, and actual workload image compatibility.
- Require a real operator and independent approval for production; never supply credentials in generated plans.
- Treat a stranded applying state as an operational incident: fence the worker and inspect the live target before any state correction. Do not blindly retry.

No live provider verification is implied by this tracker.
