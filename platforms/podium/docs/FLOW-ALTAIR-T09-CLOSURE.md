# T09 — Experience and observability closure tracker

Baseline: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` on main. Dedicated PR requested independently of the original PR #131 consolidation SOP. Scope is PFA-11-01 through PFA-11-15. Shared route, package, workspace, and roadmap files are not edited by this slice.

## Development reconciliation

8 implemented / 7 partial / 0 planned (53.3%). The following seven remain Partial; no status is promoted without canonical integration evidence.

| ID | This slice / outstanding gate |
| --- | --- |
| PFA-11-03 | Search/filter observed application resources, snapshot counts and drilldown retained. Native inventory host reader and qualification outstanding. |
| PFA-11-05 | Search structured diagnostic codes, live filtered counts, expandable diagnostics. Native runner/build log source and integrated execution outstanding. No raw output exposed. |
| PFA-11-08 | Same inventory controls for databases. Native scoped engine reader and qualification outstanding. |
| PFA-11-10 | Chart uses the same filtered inventory as the accessible table; zero remains zero and missing remains unreported. Native historical usage and billing series outstanding. |
| PFA-11-12 | Snapshot state counts; existing attention indicators remain independent of filters. Configured telemetry and external alert delivery outstanding. |
| PFA-11-13 | Existing durable outbox and SDK inbox relay unchanged. Real authorized recipient mapping, worker binding and qualification outstanding. |
| PFA-11-15 | Native labeled controls, keyboard interaction, status announcements and expanded-state semantics; focused unit regressions authored. Integrated browser keyboard, scope and provider fixture verification outstanding. |

## Acceptance

- Use the existing typed SDK observation/diagnostics contracts and shared charts/UI package. No duplicate clients or persistence.
- Verify combined search/state filters, zero-versus-missing metrics, no-match and unavailable states, and independent alert attention counts.
- Exercise both Flow and Altair with an authorized fixture in development/test; verify cross-scope denial, refresh, diagnostic filter and keyboard-only interaction.
- Run `pnpm --filter @saplings/console typecheck`, `pnpm --filter @saplings/console build` and `pnpm --filter @saplings/console test:delivery-qualification` in an installed checkout. Run the existing browser suite with a disposable local instance.
- No production providers invoked. No full build or browser execution claimed in this slice.

## Second development slice — live telemetry host and historical usage

Production startup now supports an opt-in read-only HTTPS telemetry gateway using the existing `hostJson` transport. Configure `SAPLINGS_DELIVERY_TELEMETRY` (JSON object with `endpoint` and unique `bindings`, each containing projectId, tenantId, environment, domain) and `SAPLINGS_DELIVERY_TELEMETRY_TOKEN` together. Requests contain only the selected scope/domain/action and, for diagnostics, operation ID/revision. The trusted gateway must enforce native provider identity, read permissions, scope, and deliver current observations; no fixture-mode responses are accepted by this live adapter. Existing route and repository checks still verify resource association and diagnostic revision. No network call for unbound scopes. Use a read-only credential and independently approve the endpoint. Example configuration: `{"endpoint":"https://telemetry.example.invalid/read","bindings":[{"projectId":"alpha","tenantId":"north","environment":"test","domain":"altair"}]}`.

The observations response may contain per-resource `usageHistory` with up to 24 ordered timestamped CPU/memory/storage samples from the preceding 24 hours. Missing values remain null. The UI offers resource selection, chart and accessible data table. Browser assertions cover filters, missing states, history and diagnostic keyboard interaction; corrected the changed inventory table caption locator. The gateway protocol does not itself implement native Kubernetes/AWS/engine telemetry collectors or billing. Raw compiler logs remain prohibited by the existing structured diagnostics contract. The user requested 80–100% development coverage; this slice advances 03/05/08/10/12/15 but none can be promoted merely from transport or authored tests. PFA-11-13 remains open. No native endpoints contacted and no workspace/browser test results claimed. Shared entry point and additive type contract changes require integration review.

## Third development slice — native read-only provider profiles and notification/alert wiring

- `SAPLINGS_DELIVERY_NATIVE_OBSERVATION_MODULE` is an alternative to the HTTPS telemetry gateway, using an absolute reviewed module exporting `createNativeObservationProfiles`. Each profile binds scope/domain/operation ID/provider key to the existing native driver's authorize/observe methods, optionally the existing PostgreSQL native health reader. It reads canonical journal IDs and rechecks authorization and revision, never executes the provider. Reports readiness only with verified native evidence, no fabricated usage. This is explicitly onboarded inventory, not discovery of every resource or historical metrics.
- Worker host accepts an optional `notifications` configuration containing the existing SDK transactional inbox store and delivery outbox, explicit scoped inbox/actor/requester mappings, HTTPS membership endpoint/token, and optional HTTPS alert endpoint/token. Mutually exclusive with a custom outbox handler. Membership authority must echo exact scoped identity and current allowed decision. Terminal failed/unknown runtime and dead website alerts use a deterministic event ID and require a matching accepted receipt; external sink must enforce durable idempotency. No raw logs or recipient identifiers are sent to the alert sink. This does not deliver arbitrary provider threshold alerts or qualify any actual external endpoint. Do not enable without approved identity and alert services.
- Focused native/notification regression tests added to existing qualification test files. Live integration and browser execution remain open. The host module, real membership and alert sink deployments are not supplied or qualified by this PR. Development status remains conservative pending integration review and successful verification.
