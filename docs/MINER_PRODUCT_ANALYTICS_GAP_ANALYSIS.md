# Miner product analytics — capability assessment

Scope: native product analytics inside the Saplings console; no integration credentials or external analytics provider required.

## Reference workflows
- Mixpanel: Insights, Funnels, Flows, Retention, reusable cohorts and Boards. https://github.com/mixpanel/docs/blob/main/docs/reports.mdx and https://github.com/mixpanel/docs/blob/main/docs/boards.mdx
- PostHog: Trends, Funnels, Retention, User Paths, Stickiness, Lifecycle and SQL, with saved insights and dashboards. https://posthog.com/docs/product-analytics/insights and https://posthog.com/docs/product-analytics/dashboards

## Repository assessment and PR scope

| Capability | Before | After this change |
| --- | --- | --- |
| Event capture/identity | Schema-validated consented capture, anonymous-to-user identity, dedupe | Existing |
| Trends | Event volume, distinct subjects, public property breakdown | Visual bars, report presets, run-only, edit/export |
| Funnels | Ordered steps, up to four cohorts compared | Existing engine, improved builder discovery |
| Retention | Event-return day distribution; product signup retention separately | Visualized aggregate retention |
| Paths | Missing | One-hop next-event distribution within 30 minutes |
| Stickiness | Missing | Exact active UTC-day distribution |
| Saved insights | Persist and run named report | Search, reopen/edit, run without save, JSON aggregate export |
| Event dictionary | Registered event names in datalist | Searchable event definitions and explore action |
| Dashboards | Product KPI widgets, revisioned CRUD and export | Existing dashboards linked from Miner navigation |
| Cohorts | Event/lookback/property membership | Visible cohort directory |
| Flags and experiments | Rollouts, targeting, draft/launch/stop, aggregate results | Dedicated navigation and inventory summaries |
| Growth | Campaigns, referrals, coupon telemetry, billing aggregates | Retained |
| Lifecycle, multi-event formulas, arbitrary report dashboards | Not verified/absent in reviewed report contracts | Open |
| Multi-hop paths, session replay, raw event/person explorer, SQL | Not available in reviewed report API | Open; requires separate privacy and scaling design |
| Sharing, subscriptions, alerts, data governance UI | Not implemented as comparable Miner report workflows | Open |

## Follow-up priorities
P0: verify new report contracts, authorization, scope isolation, privacy suppression, browser layout and existing workflow tests.
P1: arbitrary insight dashboard composition; multi-event trends and measures; configurable funnel windows; true cohort-by-date retention matrix; lifecycle analysis.
P2: multi-hop journey exploration, governed event stream/person inspection, analytics alerts, data dictionary metadata, sharing and export formats. Keep session replay and unrestricted SQL outside default scope pending explicit governance and infrastructure design.

This assessment describes source-level implementation, not verified production readiness or full Mixpanel/PostHog parity.

## Advanced analytics Batch 1 — implementation scope

| Capability | Implemented contract | Remaining boundary |
| --- | --- | --- |
| Multi-event trends | `multi-trend`: one to five series, daily total events or distinct subjects, optional two-series sum/difference/ratio | No arbitrary SQL/expression language or cross-series unique union |
| Property filters | Per-series AND across up to four approved public properties, OR across approved values; existing cohort filter applies to reports | No unrestricted property queries or raw profiles |
| Funnel windows | Optional `withinMinutes` on existing funnel and cohort comparison, 1–129600 minutes, repeated/restarted attempts | No exact-order/session-only mode or time-to-convert histogram |
| Multi-step journeys | `journey`: first anchor per canonical subject, depth 2–5 including anchor, 1–1440 minute total window, top 30 full sequences | No reverse or arbitrary session reconstruction |
| Cohort retention matrix | `retention-matrix`: first qualifying event per subject in complete UTC days, D0–D30, distinct returns, immature cells null | No lifetime acquisition attribution or unbounded historical lookback |
| Lifecycle | `lifecycle`: daily or Monday UTC weekly; new to observed window, returning, resurrected, dormant | Not lifetime classification; partial periods excluded |

All use the existing report endpoint, scoped storage, query budget, consented event stream, canonical identity, permissions and aggregate cache. Advanced reports and timed funnel counts apply the host minimum-subject policy; filter matches and excluded populations are checked. This is threshold-based suppression, not formal differential privacy or a guarantee against arbitrary differencing. Current deployment retention and row budgets still constrain analysis. Partial or immature intervals are not represented as zero. The report UI supports saving, editing, running without saving and exporting aggregate results, including a retention heatmap and series charts.

Batch 1 source implementation and regression coverage are complete; final-head test execution and visual acceptance remain pending. Batch 2 custom dashboards/workspaces and Batch 3 sharing/alerts/scaling are not included here.

## Consolidated Batches 2 and 3

| Capability | Source status | Boundary |
| --- | --- | --- |
| Dedicated overview and analytics pages | Implemented | In-console page state, no separate URL routing |
| Custom saved-insight boards | Implemented | Up to six ordered reports, one/two columns, responsive layout |
| Board sharing and permissions | Implemented | Private or workspace read-only; owner revision-checked writes |
| Chart controls and comparison periods | Implemented | Trend line/bar/table, preceding equal-length period for single reports |
| Governed event exploration and dictionary | Implemented, limited | Registered names and approved enum metadata, aggregate activity; no raw event stream or person profiles |
| Threshold alerts | Implemented, limited | First advanced trend series, latest complete UTC day, durable worker status receipts |
| Scheduled subscriptions | Implemented, limited | Recurring report check and authorized on-demand regeneration of last successful period; no external delivery or immutable historical snapshots |
| Export formats | Implemented | JSON and flattened CSV, spreadsheet injection escaping |
| Governed custom queries | Implemented, limited | Existing validated report builder, not SQL |
| Query scalability | Improved, limited | Six-card board cap, shared deadline, sequential execution, 100 boards/rules per scope, four due checks per tick; no warehouse benchmark |

The worker revalidates owner grants and uses revision/next-run compare-and-set before recording one scheduled receipt. It stores no report payload or numeric alert value. The console supports manual checks, schedule editing and deletion. The local profile supports manual checks only. External notification transport, individual profiles, unrestricted SQL, arbitrary dashboard layouts and distributed analytics load certification remain open. Source changes and tests are committed; final-head CI, durable-worker integration and manual visual acceptance remain required.

## Final seven-gap closure and package reuse

| Gap | Implemented | Remaining acceptance/boundary |
| --- | --- | --- |
| Governed subject profiles | Exact known subject, canonical identity, first/last observed activity and audited support/privacy case | No unrestricted people directory, traits or raw identifiers in response |
| Event-level inspection | Scoped retained timeline, approved public properties only, seven-day window, 50/page and bounded scan | No raw event payload export |
| Notification delivery | Atomic Miner notice outbox, existing SDK inbox writer, existing durable email and registered webhook jobs | Host bindings, verified recipients, provider configuration and live delivery acceptance required |
| Immutable snapshots | Captured aggregate and original period, up to ten per rule, 128 KiB per snapshot; owner authorization and privacy-deletion fencing | Expired/deleted snapshots are removed; no retention override |
| Dashboard customization | Reorder cards, title, width, per-widget chart selection, shared charts and Murphi cards | No freeform pixel-based canvas |
| Governed expressions | Bounded arithmetic over series A–E, constants, precedence and parentheses; null for division by zero | No SQL, eval or arbitrary property access |
| Distributed analytics | Process-local admission, shared DB mutation fence, replica concurrency regression and opt-in staging load harness | Live PostgreSQL and staging performance measurements required; no production SLO claim |

### Reused packages
- `@saplings/charts`: BarChart, LineChart and MultiLineChart replace duplicate visualization code; missing observations are never filled with zero. Heatmap and funnel retain their specialized semantic rendering.
- `@saplings/murphi-ui`: cards and accessible controls for boards and governed subject inspection.
- `@saplings/sdk/notifications`: canonical idempotent inbox writer. SDK worker reuses durable email and allowlisted signed webhook jobs. Notice payloads are generic and contain no report aggregates or raw events.
- `@saplings/sdk/miner`: bounded query engine, privacy controls, identity mapping, saved-report cache and scope fencing.
- `@saplings/adapters`: PostgreSQL integration reuses DrizzleStore, RLS and transactions. Existing reporting and data-exchange packages do not supply immutable analytics persistence or an expression evaluator, so those remain inside Miner.

Host setup: optional `SAPLINGS_MINER_NOTICE_BINDINGS` JSON maps a known user ID (without `u:`) to a verified email and/or approved webhook registry ID. Example: `{"operator-id":{"email":"verified@example.invalid","webhook":"approved-endpoint"}}`. Use only real host-verified recipients in deployment; the example is illustrative. Enable `miner.analytics.notice` in the webhook registry and configure the existing notification provider. Inbox notices work without external bindings. SDK jobs are at-least-once; provider-side deduplication and delivery acceptance must be verified.

Source coverage is not final certification. The previous Batches 2/3 head passed typecheck, build-and-test, browser acceptance, documentation and DevSecOps; repository formatting failed. During this follow-up an inferred declaration-type error was found and corrected via explicit Starter service contracts. Final-head checks and staging load/provider evidence remain necessary.
