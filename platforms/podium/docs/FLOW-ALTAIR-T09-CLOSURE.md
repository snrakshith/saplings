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
