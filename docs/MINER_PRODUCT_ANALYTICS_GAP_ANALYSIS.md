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
