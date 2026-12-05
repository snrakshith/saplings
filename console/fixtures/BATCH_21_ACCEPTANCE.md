# Batch 21 — local shared-hosting and template acceptance

Scope: PR #61, IDP-05-048–052, IDP-06-015–017, 026–030, 034, 039.

## Threat model (local shared-hosting fixture only)

| Trust boundary / abuse case | Mitigation | Residual risk |
| --- | --- | --- |
| Untrusted local HTTP / ingress exhaustion | Loopback host and socket checks, existing process limiters, one atomic SQLite deployment budget before auth/body parsing, bounded JSON body | Global limit permits local denial of service; reverse proxy and distributed backend require separate review |
| Multiple app instances / counter race | One singleton fixed-window row, atomic conditional upsert, rollback clock cannot reset active counter | Same SQLite file and consistent trusted host settings required; not multi-host HA |
| Mock identity / stolen bearer | Existing canonical introspection and project/environment grants; fixture checks foreign projects and revocation | Real IdP, TLS, cookie/CSRF and proxy acceptance separate |
| Database restore / access drift | SQLite online backup, reopen actual Console app, verify allowed project and denied scope, data and revocation | Backup encryption, retention, RPO/RTO and real failover remain outstanding |
| Feedback injection or unbounded writes | Authenticated project/shared scope, derived actor, 2000-byte text and 1000 rows per project, admin-only reads, no HTML rendering | Do not submit secrets; moderation and lifecycle retention policy remain outstanding |
| Archive traversal and resource abuse | Canonical MCP path and byte constraints; regular-file TAR, reserved manifest, digest checks, fresh temp extraction | Only trusted generated fixture plans executed; never execute user-provided plans |
| Template dependency supply chain | Require reviewed version-pinned lockfiles and frozen install before claiming build acceptance | Generated standalone profiles currently lack lockfiles; React/full-stack/native frozen build not established |

## Evidence

- IDP-05-048: isolated Node 22 SQLite test passed across two database connections; 10,000 denied attempts keep one row. Actual two-app test added but not executed here.
- IDP-05-049/050: two actual Console instances, mocked IdP, shared database, restored HTTP policy test authored; execution outstanding.
- IDP-05-051: bounded counter test passed; HTTP load latency/memory measurement remains outstanding.
- IDP-05-052: threat model above; review required.
- IDP-06-015/016/017: existing canonical TAR tests retained; additional real generated archive extraction/hash/budget cases authored, not executed here.
- IDP-06-027: downloaded Node health test wired after extraction; execution outstanding.
- IDP-06-034: persistent scoped feedback API and UI authored; HTTP/browser verification outstanding.
- IDP-06-026/028/029/030/039: frozen lock verification, React/full-stack/native builds and declaration-based examples still open. No placeholder pass or substitute template claims.
- Run targeted tests in a provisioned checkout: `pnpm exec vitest run console/fixtures/batch-21-ingress.test.mjs console/fixtures/batch-21-shared-host.test.mjs console/fixtures/batch-21-template.test.mjs tests/mcp-source-archive.test.mjs` after building package dependencies.

No CI workflows modified or inspected. Repository dependency installation and full test suite unavailable in this execution environment. Canonical checklist statuses intentionally unchanged pending applicable acceptance.
