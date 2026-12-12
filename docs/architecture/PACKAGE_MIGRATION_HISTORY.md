# Package migration history

Historical record — consolidated on 12 December 2026 in PR #147. This is not an active package specification or release qualification report.

The 28 standalone packages were retired during SDK/UIkit consolidation. Their 84 original specification files remain recoverable from [the pinned original Git tree](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages). The 86-file duplicate archive is removed from the current tree, not Git history. All 84 original blob hashes matched before removal. Current sources of truth: [SDK](../../packages/sdk/README.md), [UIkit](../../packages/uikit/README.md), [Types](../../packages/types/README.md), [active feature inventory](../features/README.md).

## Replacement map

| Former package | Current public export(s) | Historical specifications |
| --- | --- | --- |
| `@saplings/client` | `@saplings/uikit/client` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-client) |
| `@saplings/collaboration` | `@saplings/sdk/collaboration` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-collaboration) |
| `@saplings/documents` | `@saplings/sdk/documents` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-documents) |
| `@saplings/forms` | `@saplings/uikit/forms` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-forms) |
| `@saplings/hooks` | `@saplings/uikit/hooks` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-hooks) |
| `@saplings/i18n` | `@saplings/uikit/i18n` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-i18n) |
| `@saplings/offline` | `@saplings/sdk/offline` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-offline) |
| `@saplings/react` | `@saplings/uikit/react` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-react) |
| `@saplings/realtime` | `@saplings/sdk/realtime` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-realtime) |
| `@saplings/remote-config` | `@saplings/uikit/remote-config` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-remote-config) |
| `@saplings/state` | `@saplings/uikit/state` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-state) |
| `@saplings/utils` | `@saplings/uikit/utils` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-utils) |
| `@saplings/validations` | `@saplings/uikit/validations` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-validations) |
| `@saplings/tenancy` | `@saplings/sdk/tenancy` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-tenancy) |
| `@saplings/billing` | `@saplings/sdk/billing` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-billing) |
| `@saplings/metering` | `@saplings/sdk/metering` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-metering) |
| `@saplings/entitlements` | `@saplings/sdk/entitlements` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-entitlements) |
| `@saplings/workflows` | `@saplings/sdk/workflows` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-workflows) |
| `@saplings/webhooks` | `@saplings/sdk/webhooks` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-webhooks) |
| `@saplings/notifications` | `@saplings/sdk/notifications` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-notifications) |
| `@saplings/governance` | `@saplings/sdk/governance` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-governance) |
| `@saplings/authorization` | `@saplings/sdk/authorization` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-authorization) |
| `@saplings/storage` | `@saplings/sdk/storage`, `@saplings/uikit/storage` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-storage) |
| `@saplings/data-exchange` | `@saplings/sdk/data-exchange` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-data-exchange) |
| `@saplings/branding` | `@saplings/sdk/branding` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-branding) |
| `@saplings/growth` | `@saplings/sdk/growth` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-growth) |
| `@saplings/support` | `@saplings/sdk/support`, `@saplings/uikit/support` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-support) |
| `@saplings/reporting` | `@saplings/sdk/reporting` | [Original triplet](https://github.com/snrakshith/saplings/tree/45308d233eacc28ba6238a4276d14bb417e1f417/docs/features/packages/saplings-reporting) |

Replacement subpaths were checked against the package manifests. Shared types may belong to `@saplings/types`. Export registration is not runtime or consumer compatibility certification.

## Acceptance preservation and owner handoff

Historical acceptance text below is verbatim, including obsolete standalone build/pack wording. Apply still-relevant requirements to the replacement exports, not retired packages. Current owning package and feature-level backlog remain authoritative. No historical gap is marked complete by consolidation. Owners must reconcile any additional unique gaps from the linked original triplets before declaring capability-level production readiness.

### @saplings/client

- Current owner: `@saplings/uikit/client`.
- Original acceptance: Build and pack @saplings/client from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/collaboration

- Current owner: `@saplings/sdk/collaboration`.
- Original acceptance: Build and pack @saplings/collaboration from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/documents

- Current owner: `@saplings/sdk/documents`.
- Original acceptance: Build and pack @saplings/documents from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/forms

- Current owner: `@saplings/uikit/forms`.
- Original acceptance: Build and pack @saplings/forms from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/hooks

- Current owner: `@saplings/uikit/hooks`.
- Original acceptance: Build and pack @saplings/hooks from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/i18n

- Current owner: `@saplings/uikit/i18n`.
- Original acceptance: Build and pack @saplings/i18n from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/offline

- Current owner: `@saplings/sdk/offline`.
- Original acceptance: Build and pack @saplings/offline from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/react

- Current owner: `@saplings/uikit/react`.
- Original acceptance: Build and pack @saplings/react from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/realtime

- Current owner: `@saplings/sdk/realtime`.
- Original acceptance: Build and pack @saplings/realtime from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/remote-config

- Current owner: `@saplings/uikit/remote-config`.
- Original acceptance: Build and pack @saplings/remote-config from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/state

- Current owner: `@saplings/uikit/state`.
- Original acceptance: Build and pack @saplings/state from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/utils

- Current owner: `@saplings/uikit/utils`.
- Original acceptance: Build and pack @saplings/utils from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/validations

- Current owner: `@saplings/uikit/validations`.
- Original acceptance: Build and pack @saplings/validations from a clean frozen pnpm install; run import/type checks for supported entry points and a consumer integration test. Verify no production bundle accidentally includes dev engines or incompatible browser/Node code.

### @saplings/tenancy

- Current owner: `@saplings/sdk/tenancy`.
- Original acceptance: Build and pack @saplings/tenancy from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a verified actor, transactional store, access and audit services. Infrastructure provisioning and tenant lifecycle deployment checks remain host-owned.

### @saplings/billing

- Current owner: `@saplings/sdk/billing`.
- Original acceptance: Build and pack @saplings/billing from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable store and verified payment adapters. Provider settlement, tax and reconciliation still require acceptance evidence.

### @saplings/metering

- Current owner: `@saplings/sdk/metering`.
- Original acceptance: Build and pack @saplings/metering from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Shared BillingService preserves one usage ledger. Set stable event IDs and validate serialized durable transactions; independent meter engine not yet extracted.

### @saplings/entitlements

- Current owner: `@saplings/sdk/entitlements`.
- Original acceptance: Build and pack @saplings/entitlements from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use verified actor context and server-side access checks. Seat, plan and add-on composition is still expansion scope.

### @saplings/workflows

- Current owner: `@saplings/sdk/workflows`.
- Original acceptance: Build and pack @saplings/workflows from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use trusted registered handlers and a durable store. External side effects need reconciliation; distributed worker validation remains open.

### @saplings/webhooks

- Current owner: `@saplings/sdk/webhooks`.
- Original acceptance: Build and pack @saplings/webhooks from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use reviewed transport and signature policy. Retry infrastructure and live provider validation remain open.

### @saplings/notifications

- Current owner: `@saplings/sdk/notifications`.
- Original acceptance: Build and pack @saplings/notifications from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure a provider and verified application scope. This facade does not add durable inbox or outbox features beyond the canonical implementation.

### @saplings/governance

- Current owner: `@saplings/sdk/governance`.
- Original acceptance: Build and pack @saplings/governance from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Configure retention and legal-hold policy. Provider-wide erasure and residency evidence remain open.

### @saplings/authorization

- Current owner: `@saplings/sdk/authorization`.
- Original acceptance: Build and pack @saplings/authorization from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

### @saplings/storage

- Current owner: `@saplings/sdk/storage`, `@saplings/uikit/storage`.
- Original acceptance: Build and pack @saplings/storage from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Use a durable provider, tenant keys and authorization. InMemoryStorage is for local development only.

### @saplings/data-exchange

- Current owner: `@saplings/sdk/data-exchange`.
- Original acceptance: Build and pack @saplings/data-exchange from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access.

### @saplings/branding

- Current owner: `@saplings/sdk/branding`.
- Original acceptance: Build and pack @saplings/branding from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. ASCII DNS names only. DNS ownership, uniqueness, certificate provisioning and routing are not implemented.

### @saplings/growth

- Current owner: `@saplings/sdk/growth`.
- Original acceptance: Build and pack @saplings/growth from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned.

### @saplings/support

- Current owner: `@saplings/sdk/support`, `@saplings/uikit/support`.
- Original acceptance: Build and pack @saplings/support from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Elapsed wall-clock deadline only. Does not implement ticket persistence, working hours or paused clocks.

### @saplings/reporting

- Current owner: `@saplings/sdk/reporting`.
- Original acceptance: Build and pack @saplings/reporting from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Pure time-window helper. Query authorization, reporting schedules, export and data retention remain application-owned.

## Historical identity inventory

The following stable retired IDs are consumed by the reference checker. Do not restore obsolete package directories to satisfy old links.

- Retired ID: `saplings-client`
- Retired ID: `saplings-collaboration`
- Retired ID: `saplings-documents`
- Retired ID: `saplings-forms`
- Retired ID: `saplings-hooks`
- Retired ID: `saplings-i18n`
- Retired ID: `saplings-offline`
- Retired ID: `saplings-react`
- Retired ID: `saplings-realtime`
- Retired ID: `saplings-remote-config`
- Retired ID: `saplings-state`
- Retired ID: `saplings-utils`
- Retired ID: `saplings-validations`
- Retired ID: `saplings-tenancy`
- Retired ID: `saplings-billing`
- Retired ID: `saplings-metering`
- Retired ID: `saplings-entitlements`
- Retired ID: `saplings-workflows`
- Retired ID: `saplings-webhooks`
- Retired ID: `saplings-notifications`
- Retired ID: `saplings-governance`
- Retired ID: `saplings-authorization`
- Retired ID: `saplings-storage`
- Retired ID: `saplings-data-exchange`
- Retired ID: `saplings-branding`
- Retired ID: `saplings-growth`
- Retired ID: `saplings-support`
- Retired ID: `saplings-reporting`

Historical baseline: `45308d233eacc28ba6238a4276d14bb417e1f417`.
