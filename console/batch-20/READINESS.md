# Batch 20: public shared-hosting readiness

**Decision: NO-GO.** Keep the existing loopback-only bind and chart publicIngress.enabled=false. No checklist toggle, environment flag or chart value is sufficient to bypass this gate. A subsequent reviewed code change must implement shared hosting and remove the hard fail only after the evidence below is accepted.

| P0 control | Required acceptance evidence | Current evidence |
| --- | --- | --- |
| IDP-05-033 tracing | Real exporter captures request and provider spans; no user IDs, tokens, URLs or body attributes | Request instrumentation and tenant-provider hooks; exporter acceptance pending |
| IDP-05-034/035 audit | Durable receiver idempotency, retry and duplicate suppression; alerts and backlog monitoring | Local append-only source + checkpointed HTTPS interface and mock tests; external sink unverified |
| IDP-05-036–039 backup/DR | Encrypted snapshot, corruption rejection, compatible migration check, retention, measured restore drill | Commands and runbook; drill pending |
| IDP-05-040–044 deployment | TLS, secret refs, probes, restrictive security context, CPU/memory budgets, enforcing CNI, multi-replica PDB and rolling recovery | Private chart and staged shared values; actual image/cluster/HA not validated |
| IDP-05-046/047 session | Independent replicas use same approved transactional session backend; login/callback/access and logout across replicas | Two app instances on one local SQLite database test added; distributed deployment unverified |
| Shared ingress | Trusted proxy, exact HTTPS callback and secure cookies, CSRF enforcement, no direct pod access, distributed rate limits, correct host/origin policy | Loopback only; blocked |
| Shared data | Supported transactional shared store, migrations, replica-safe writer fencing, distributed lock and failover | SQLite only; blocked |
| Other P0 controls | Reconcile all current IDP-05 P0 rows, independent security review and required acceptance | Not certified |

Record exact commit, image digest, cluster, test artifact, reviewer and date for every check. Do not put credentials or customer records in evidence. Any failed, missing, stale or mock-only evidence is a no-go for public bind. Required PR acceptance gates remain unchanged.
