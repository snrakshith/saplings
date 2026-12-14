# Flow / Altair — T02 identity and isolation closure

Baseline: `8a1644c51b62fd9be978c3eaf95dec9686ba9949` on main.
Scope: PFA-02-01…15, with changes restricted to the two remaining Partial tasks. The main roadmap remains authoritative. This dedicated PR supersedes the previous single-PR workflow for T02 only.

## Baseline and target

| Task | Baseline | Exit gate |
|---|---|---|
| PFA-02-14 — Enforce tenant scope in all delivery/provisioning queries | Partial | Full route-to-repository and provider-read scope coverage, with positive and negative SQLite/PostgreSQL contracts |
| PFA-02-15 — Execute OIDC, membership and browser security regression | Partial | Executed local issuer, native membership, step-up and browser negative/positive scenarios, with reproducible evidence |

13/15 Implemented (86.7%); 2 Partial; 0 Planned. Target 15/15. No status promotion in this kickoff commit.

## Implementation lanes

### A — scope enforcement (PFA-02-14)

Reuse the existing Podium session and Kingsman project membership, canonical tenant registry, `WebsiteScope`, `RuntimeRepository` and `WebsiteRepository`. Do not add a parallel identity registry or persistence backend.

- [ ] Trace every method in `src/server/routes/delivery-platform.ts` through the existing authorize boundary and repository call; verify project, tenant and environment predicates on list, lookup, history, dashboard, observations, diagnostics, profiles, previews, domains, health and mutations.
- [ ] Verify resource/backup references, idempotency, cursor pagination, operation ownership and provider observations cannot cross scope; verify no foreign metadata is returned through summaries or error responses.
- [ ] Extend `tests/delivery-scope.test.mjs`, `tests/website-delivery.test.mjs`, `tests/runtime-delivery.test.mjs`, and `tests/runtime-scope-constraints.test.mjs` as needed. Use two tenants in one project, repeated tenant IDs across projects, and distinct environments. Include positive control cases.
- [ ] Extend existing `tests/postgres-runtime-delivery-contract.mjs` and `tests/postgres-website-delivery-contract.mjs` for parity. Run through the existing disposable PostgreSQL harness; do not target production.
- [ ] Submit any required shared route/repository fixes for integration review rather than changing unrelated tracks.

### B — identity and security regression (PFA-02-15)

- [ ] Reuse `src/server/middleware/delivery-access-policy.ts`, `native-resource-policy.ts`, `operator-policy.ts`, and the existing enterprise/browser authentication mechanisms.
- [ ] Extend `tests/browser-identity.mjs` and `tests/fixtures/identity.mjs` with delivery-specific scenarios using the local signed issuer fixture: valid session, wrong issuer/audience, expired or invalid signature, nonce mismatch, logout/revocation.
- [ ] Verify viewer/editor/operator restrictions, denied native membership, unavailable membership provider (fail closed where enforced), wrong project/environment, machine and emergency grant denial, missing/expired step-up, and authorized read/mutation controls.
- [ ] Run browser checks against actual canonical Flow/Altair routes; verify direct navigation and API calls independently of UI visibility.
- [ ] Keep production issuer and provider qualification separate from local development evidence; never use real credentials or external resources for these fixtures.

## Verification

From repository root, with the workspace dependencies installed and the supported Node version:

```sh
pnpm install --frozen-lockfile
pnpm --filter @saplings/console build
pnpm --filter @saplings/console test:website-delivery
pnpm --filter @saplings/console test:runtime-delivery
pnpm --filter @saplings/console test:delivery-qualification
cd platforms/podium
node tests/browser-identity.mjs
```

Use the existing PostgreSQL contract runner with a disposable database. Browser verification requires the existing Playwright browser setup. Record exact commit, command, pass/fail counts, fixture environment and outstanding blockers; do not record tokens or raw identity claims. The kickoff has not executed these commands.

## Merge gates

- [ ] PFA-02-14: scope audit, fixes where required, positive/negative tests and SQLite/PostgreSQL results.
- [ ] PFA-02-15: executed identity, membership and browser security regression.
- [ ] Existing 13 implemented tasks retain their coverage.
- [ ] Review shared wiring with integration owner; reconcile roadmap, closure and parallel engineering metrics only after evidence.
- [ ] No unrelated functionality removal, CI trigger edits, production changes or new provider dependencies.

This file records the work plan, not completed implementation or verified security qualification.


## Implementation iteration — T02

| Task | Development delivered in PR #133 | Remaining closure evidence | Status |
|---|---|---|---|
| PFA-02-14 | Canonical delivery path recognition before admin shortcut; deny encoded/case aliases; fail closed on unknown delivery route permissions; populated four-scope SQLite fixture; expanded PostgreSQL negative lookups, history, inventory, dashboard, and mutations | Execute repository and actual route contracts, finish full provider query audit | Partial |
| PFA-02-15 | Organization-enforced non-admin delivery requests require available native membership policy; signed issuer/browser cases for wrong issuer, audience, nonce, expiry, signature, revocation, wrong project/environment, missing tenant, membership denial, raw bearer and missing/stale/fresh MFA | Execute actual Playwright browser and membership regression; full typecheck/build | Partial |

The route-policy change deliberately requires canonical lowercase, unencoded delivery paths, matching the existing project/tenant/environment and operation identifiers. Non-delivery policy is unchanged. Native membership is required for organization-enforced non-admin delivery grants; deployments using claim-only organization mode must configure the native organization service before those grants access delivery. Existing local admin and non-enforced grant semantics are preserved. No new identity system or external calls have been introduced.

### Source and test evidence

- Middleware: commits `9dd5da4`, `b8fd6e8`, `c7bf809`.
- Policy regression: `b52c4ed`; SQLite populated-scope regression: `13cbaff`; PostgreSQL contract extensions: `bab8c0b`, `c9195c1`.
- Browser regression: `e403ad2`, `bbe617c`.
- Isolated dependency-free regression: `4be1b22`.

Node v22.16.0: **5/5 isolated delivery-access-policy tests passed**, using a local source copy whose Git blob hash matched `2a793b4badc2eccb303ab2b459925d83c066ea01`. The five assertions groups are retained in `tests/t02-delivery-access-isolated.test.mjs` (the local run used the same test bodies with a local import path). Reproduce in the repository:

```sh
node --experimental-strip-types --test platforms/podium/tests/t02-delivery-access-isolated.test.mjs
```

Full checkout is blocked in this execution environment by GitHub DNS resolution; pnpm is absent. The isolated result does not verify the complete operator/native middleware, actual routes, SQLite/PostgreSQL integrations, browser suite, or production qualification. Do not promote either roadmap row yet. No CI workflow edits and no live infrastructure or credentials used.

Current verified roadmap: 13/15 Implemented (86.7%), 2 Partial, 0 Planned. Both pending items have additional implementation and executable regressions, but **100% is not yet verified**. Run the remaining gates in this document before updating canonical metrics.
