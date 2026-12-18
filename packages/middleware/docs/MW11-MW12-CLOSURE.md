# MW11–MW12 consumer adoption and final expansion

Baseline: PR #163 at b7380bf09bd72f967a39c434a8b9acd6fa399597 against main. Historical MW01–MW08 qualification at aadf9d7 was green. MW09–MW10 CI, SAP, docs and lockfile passed; DevSecOps reported missing rate admission at two raw upload test endpoints. This iteration mounts real, bounded express-rate-limit on both test routes and pins it as a root development dependency. Fresh remote DevSecOps is required. The first combined-head run then caught advisory 1130722 on the introduced limiter’s pinned IP parser. Align the root test limiter and all adopted standalone APIs with SAP’s reviewed express-rate-limit 8.7.6 and ip-address 10.7.7 locks (Martin resolves its existing unlocked npm workspace). No audit exception or security gate relaxation.

## MW11 adoption matrix

| Consumer | Adoption | Retained authority |
| --- | --- | --- |
| Podium console | Workspace dependency, shared request context, sensitive-route no-store, lifecycle completion logging and instrumentation bridge | Existing trusted ingress, operator/customer sessions, approval, SQLite/audit, promise-aware drain |
| Martin API | Standalone source build, context and /v1 no-store | Console-origin control plane and distinct service-origin JWT/API-key router, existing limiters and database |
| Siza | Gateway issues generated correlation ID, removes inbound forwarding hints as before, returns canonical response ID and no-store for domain API responses; platform API adopts correlation from its internal loopback gateway only | Domain routes, raw callback handling, health/readiness, domain-owned JWT/workspace policy; governance remains development-only |
| K12 | Shared context, API no-store | Existing CORS, rate admission, auth, parser and MongoDB |
| Ecommerce | Shared context and API no-store via Node 22.12+ ESM interop | Existing ecommerce route logic, rate admission, sessions and stores |
| Harbor | Retained independent Node 18 gateway; SAP/SDK own consolidated runtime. Do not force Node 22 package into Node 18 deployment. | Existing gateway routing/authorization |
| Kingsmen/Pigeon, Pulse, Kubera | Original/reference deployments retained; unified SAP and consolidated SDK already own active shared capabilities. Avoid second domain implementation. | Historic specialized contracts |
| Atlas | Explicitly excluded from SAP consolidation; historical-source gate continues to reject modifications. | Existing independent web-intelligence service |

The standalone builder compiles one canonical middleware source into ignored generated outputs using each application's installed TypeScript/Node types. From the repository checkout, run the consumer install then `npm run build:middleware` (automatic before normal start/dev/build as appropriate). Build stages must include dev dependencies, repository source and the shared script; copy generated runtime output alongside built server for a deployment artifact. No checked-in source duplication. Existing Martin workspace has no checked-in npm lock; no new independent lock is fabricated. Siza, K12 and ecommerce compiler dependencies have exact npm locks; Podium uses the root pnpm lock. npm production-only install is not a source-build step.

SAP historical snapshot and source-import inventories remain immutable. Seven current original-product files have individually pinned MW11 adaptation hashes and prior source provenance. The previously reviewed Podium manifest package consolidation remains independently verified against archived prior bytes; no broad exclusion was added.

## MW12 independent adapters and profiles

Fetch is a separate subpath for hosts using standard Request/Response, not a Node request conversion. It provides generated identity-neutral correlation, guarded composition, bounded UTF-8/JSON input, cancellation, dispatch deadline, sanitized errors and private-by-default responses. Host auth, browser policy and routing remain host-owned. No current active Express application is forced into Fetch, and no edge deployment is certified.

```ts
import { createFetchHandler, fetchJson, readFetchJson } from '@saplings/middleware/fetch';

export const handle = createFetchHandler(async (request, context) => {
  const input = await readFetchJson(request, context, 16_384);
  return fetchJson({ received: input !== undefined });
}, [], { timeoutMs: 2000 });
```

For Node SSE, SDK RealtimeHub uses `createSseTransport` for framing, heartbeat, raw stream no-store/no-transform, compression bypass, byte-bounded backlog and exact-once disconnect cleanup. Its existing verified principal, channel policy, broker, replay cursor, journal and audit/disconnect accounting are authoritative. Transport frames are fixed-format, bounded and reject header/line injection; a slow or malformed stream closes rather than accumulating data. SSE heartbeat is capped at five minutes, frame size at 1 MiB in SDK, buffer at 1 MiB. No duplicate hub, event store or authorization. Streaming response lifetimes are outside the Fetch dispatch/header deadline.

Named public, machine/admin, gateway, signed webhook and upload profiles compose context, no-store, deadline, explicit host boundary and admission with appropriate ordered phases. Protected profiles require a verified principal and a real authorization stage. Upload profile authorizes before upload consumption; use a parser/scanner stage that calls next only when safe. Signed event verification must consume exact raw bytes, before parsing. Use existing provider-specific verified webhook functions; no fake identity or authorization default. Existing CLI/MCP and starter scaffolds already provide application-specific policies; exposing insecure generated default profiles solely to increase surface area is not justified. Opt in by importing the profiles in real feature routes.

## Verification and rollout

Local measured run (Node 24.24.0, 120 requests per case, concurrency 8, 20 warmups) from `final-expansion.test.mjs`:

| Case | p50 ms | p95 ms | p99 ms | HTTP errors |
| --- | ---: | ---: | ---: | ---: |
| Bare Node HTTP | 14.56 | 43.34 | 66.20 | 0 / 120 |
| Express public profile with admission and deadline | 22.17 | 97.16 | 135.16 | 0 / 120 |

Regression budget: zero errors, p95 <= max(250ms, 8 × same-run bare p95); measured run budget 346.74ms. Deliberately generous shared-runner guard, not an SLA, production throughput claim or performance improvement claim. Repeat on release-controlled infrastructure to establish environment-specific SLOs. Node-only `@saplings/testing/http` fixtures bind IPv4 loopback, bound load and clean up sockets; deterministic adapter failures and cancellation are exercised.

Checks: standalone builds and real emitted HTTP contracts, manifest-lock validation, bounded active-source retired-import/duplicate check, Fetch JSON/cancellation/HEAD/credential cache policy, profile admission/auth order, SSE lifecycle and invalid frames, upload regression, source provenance tests, package export/clean-import smoke and existing SDK realtime/Podium ingress tests. See GitHub workflow checks for remote qualification. No live provider, database, edge deployment or load-capacity certification is implied. CI uses Node 26; local environment uses Node 24, so locked root CI remains the final release gate. Do not mark production qualified until all required workflows pass.
