# Website delivery foundations (batches 2–5)

## Schema mapping

| Legacy model | Canonical ownership |
| --- | --- |
| Flow organizations, projects, keys | Podium organization membership, project, tenant, session; no independent website keys |
| Flow releases, OTA updates | Delivery release and artifact records; mobile protocol stays isolated |
| Flow audit events | Podium HTTP audit |
| Altair teams, services | Podium project/team, tenant, explicit environment |
| Altair resources, jobs | Future scoped resource and scheduled-workload domains |
| Altair operations | Durable operation state with idempotency and leases |
| Altair audit | Podium HTTP audit plus future worker events |

Current runtime remains SQLite. The website release queue shares the existing database and composite tenant foreign key. The proposed PostgreSQL migration mirrors the website schema against console_pg_tenants; no PostgreSQL cutover or dual writes are enabled. It is not yet in the migration ledger. PostgreSQL repository and full Altair/mobile schemas remain outstanding.

## Implemented local control plane

- Authenticated scoped website history, immutable commit-based release request and independent approval. Existing Kingsman authorization and native applications permissions; existing MFA gate extended for mutations. Emergency and machine grants denied. Legacy Flow and Altair services are not connected.
- Atomic idempotency per requester and scope; queue state stored in the release row rather than a separate broker (no DB-to-broker dual write). Worker claims, fencing tokens, heartbeat and bounded dead-letter attempts. No worker HTTP endpoint.
- Build plan validation, static framework detection helper, validated relative paths, secret references, immutable artifact manifest metadata, HMAC verifier helper, preview identifier and deterministic host helper. Helpers do not represent provider integrations.
- Revisioned release selection/rollback metadata with immutable promotion history. No HTTP promotion endpoint until trusted live provider verification is available.
- Scope-aware website request/approval UI and history. Queued or ready metadata does not prove live hosting.

## Remaining production integration

Connect approved GitHub App installation/repository grants and signed webhook route with replay protection; do not run arbitrary repositories on the Podium API host. Build runners must be isolated, resolve commit and verify source, enforce egress and resource limits, install pinned dependencies and upload verified artifacts. A manifest digest alone is not artifact verification. Configure S3, CloudFront, Route 53, ACM, domain TXT verification, HTTPS health, preview cleanup and CDN invalidation. Enforce separate production reviewer and live traffic verification. Never inject secret references into public static assets. Integrate full Altair/mobile runtime authorization and queries. Execute root build, node tests, browser, PostgreSQL and AWS sandbox qualification. No external credentials or infrastructure were supplied or used.

## Worker integration increment

`runWebsiteJob` accepts a trusted isolated runner and the existing Saplings StorageAdapter put/get interface. It checks the pinned checkout receipt, verifies artifact hashes, uploads to a scope/attempt/digest prefix and reads each object back before marking the release ready. The artifact prefix is persisted in the SQLite release row and returned to the host; traffic activation is still not enabled. No production build runner or storage client is automatically started. Static secret injection explicitly fails closed. The DNS helper verifies a generated TXT token against DNS, but scope-owned domain records and UI are now implemented; Route 53 and certificate issuance are still outstanding.

Run `pnpm --filter @saplings/console build` then `node --test platforms/podium/tests/delivery-scope.test.mjs platforms/podium/tests/website-delivery.test.mjs`. No tests executed here.

Scoped domain challenge requests are durable, verification rechecks the TXT value, and a unique index prevents cross-scope ownership. No routing or certificate is created. PostgreSQL migration parity for the new domain and artifact columns remains outstanding.

## PostgreSQL parity increment

Migration 10 is registered in the canonical migration ledger. `PostgresWebsiteRepository` supports the website queue, scope, domains and release selection; it is not wired into the active HTTP host. The opt-in `tests/postgres-website-delivery-contract.mjs` exercises two pools with an isolated database, including stale worker fencing and duplicate domain claims. The runtime still refuses mixed persistence; coordinated cutover and all legacy Flow/Altair schemas remain outstanding. No PostgreSQL contract was run here.
