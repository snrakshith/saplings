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

- IDP-05-048: isolated Node 22 SQLite test passed across two database connections (implementation blob 2ba2596); actual two-app test authored, execution outstanding.
- IDP-05-049/050: two actual Console instances, mocked IdP, shared database, restored HTTP policy test authored; execution outstanding.
- IDP-05-051: isolated shared ingress core benchmark, 10,000 requests, 600 accepted, 9,400 denied, one row, p95 0.931 ms, p99 1.210 ms, peak sampled RSS increase 10,092,544 bytes. Node 22.16.0; sequential calls across two connections, not concurrent HTTP load or production SLA. Benchmark regression test added.
- IDP-05-052: documented trust boundaries and abuse cases above; security review outstanding.
- IDP-06-015/016/017: isolated Node 22 tests passed using exact source-archive blob 8cff7c7 and apply blob 96892fc, with equivalent object validator and Node test adapter. Standard tar extracted paths and Unicode content, SHA-256 matched, and single/cumulative byte, count and reserved-path rejection passed. Existing canonical Vitest suite and generated-profile extraction tests remain to run.
- IDP-06-026–030: explicit local archive-to-build harness covers all four actual canonical profiles. Verifies archive bytes before fixture-only local package overrides; resolves a fresh lock once, then requires frozen install with unchanged lock digest, Node tests, React production build, full-stack backend tests and frontend build, and mobile tests/typecheck/Android+iOS JS bundles. No generated lockfile is shipped; native devices and cross-host reproducibility remain unverified. Build execution outstanding.
- IDP-06-034: persistent scoped feedback API/UI; HTTP/browser acceptance pending.
- IDP-06-039: compile exact client README quick start and query-parameter examples against actual built package declarations; execution pending.

## Run locally

First install the repository with its existing frozen lock and build package dependencies.
Then run:

```sh
pnpm exec vitest run console/fixtures/batch-21-ingress.test.mjs console/fixtures/batch-21-shared-host.test.mjs console/fixtures/batch-21-load.test.mjs console/fixtures/batch-21-template.test.mjs console/fixtures/batch-21-package-examples.test.mjs tests/mcp-source-archive.test.mjs
node console/fixtures/verify-downloaded-templates.mjs all
```

The opt-in build runner supports individual profile names and needs a package registry or populated store, a working pnpm, tar, and built local packages. It executes only fixed host-side commands on trusted repository-generated plans, never arbitrary user archives or plan commands. No CI workflows modified or inspected. Full repository, build harness, browser and live acceptance were not executed here.
