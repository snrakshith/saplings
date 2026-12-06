# Batch 27 — Infrastructure operations, secrets and observability

Scope: IDP-09-032–043, 045, 047, 048. The immutable assignment plan is unchanged.

## Engineering evidence and acceptance boundary

| IDs | Implementation and regression evidence |
| --- | --- |
| 032–036 | Host-bound exact workload/tenant/actor and reference allowlists; rotation CAS contract; deterministic fixture; metadata-only evidence and policy view; stale after five minutes, unavailable is never healthy. |
| 037–039 | Fixed log event codes, levels, bounded pagination and time windows; correlation ID and exact tenant/target checks; fixed metric allowlist. |
| 040–043 | Host SLO compare-and-set with explicit source and threshold; correlated incident events; deterministic degraded service fixture; cost estimate with assumptions and unknowns. |
| 045 | Provider payload projection and generic errors; regression injects a raw secret sentinel into returned data and exceptions. |
| 047 | Two independently authenticated browser actors propose, approve and deploy two mock image digests, then independently approve rollback. Fixture releases are independently published. This does not establish a production release-to-image attestation. |
| 048 | [Infrastructure and secret operations SOP](../../docs/CONSOLE_INFRASTRUCTURE_SECRET_SOP.md). |

## Reproduction (local, no CI changes)

From a repository checkout with workspace dependencies built:

```sh
pnpm --filter @saplings/console build
node --test console/fixtures/batch-27-infrastructure.test.mjs
node console/test/batch-27-deployment-browser.mjs
```

The browser requires a Playwright Chromium installation (or the existing PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH). Tests are authored but were not executed in the connector-only implementation session; keep canonical closure status unverified until the corresponding local evidence exists. The fixture is synthetic, not proof of live Infisical, Prometheus, Loki, Tempo, Kubernetes or AWS acceptance.
