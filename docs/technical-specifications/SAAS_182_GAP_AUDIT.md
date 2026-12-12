# SaaS 182-feature source audit — 0.17.0

All **182/182** dossiers reviewed and updated with shared input/output validation and authorization extension points. **39** features reference new cross-cutting/domain hardening; **143** retain the original reference path. **0** features are independently certified production-ready. Shared contract tests are not 182 full end-to-end implementations.

The top unchecked P0 gap is retained for every feature. Original feature documentation remains detailed and open until each acceptance criterion is independently demonstrated. External provider integrations require merchant/cloud credentials; deployments, legal retention, real production load and independent audit cannot be truthfully closed in a local build.

| Feature | Current implementation | Shared/domain enhancements | Most important remaining P0 requirement |
|---|---|---|---|
| [SAAS-001](../features/saas/README.md#saas-001) User registration | local | accounts | Enforce normalized email uniqueness under concurrent registration; password policy, breached-password check and verification requirement must be configurable. |
| [SAAS-002](../features/saas/README.md#saas-002) Passwordless authentication | local | accounts | Bind passwordless challenge to tenant, account, purpose and redirect; rate-limit issue and consumption, delivery with redacted token logs. |
| [SAAS-003](../features/saas/README.md#saas-003) Email verification | local | accounts | Require authenticated email-change workflow and invalidate previous challenges when email changes; verify delivery and expiry. |
| [SAAS-004](../features/saas/README.md#saas-004) Password reset | local | accounts | Make reset token consumption and credential rotation atomic; revoke sessions/API refresh tokens and invalidate previous resets. |
| [SAAS-005](../features/saas/README.md#saas-005) Login and logout | local | accounts | Add MFA-aware session cookie/refresh integration, revocation propagation and brute-force protection at edge. |
| [SAAS-006](../features/saas/README.md#saas-006) Session management | local | accounts | Index session expiry, rotate refresh credentials, support per-device and all-device revocation, enforce inactivity. |
| [SAAS-007](../features/saas/README.md#saas-007) JWT validation | hybrid | shared only | Pin allowed algorithms, issuer and audience, JWKS cache/rotation and outage policy; reject malformed claims and clock skew. |
| [SAAS-008](../features/saas/README.md#saas-008) API key lifecycle | local | shared only | Hash keys at rest, enforce scope subsets and expiry, rotate with overlap and owner-specific revocation. |
| [SAAS-009](../features/saas/README.md#saas-009) MFA and step-up auth | hybrid | accounts | Add recovery codes, safe factor recovery and step-up per operation; support clock drift within policy, encrypted secret rotation. |
| [SAAS-010](../features/saas/README.md#saas-010) SSO and SAML | provider | shared only | Configure enterprise SAML broker, metadata signing, assertion audience, IdP certificate rollover and account linking. |
| [SAAS-011](../features/saas/README.md#saas-011) OAuth2 and OIDC | provider | shared only | Complete OIDC provider onboarding, refresh token rotation and logout/revocation against configured identity provider. |
| [SAAS-012](../features/saas/README.md#saas-012) Social login | provider | shared only | Implement provider-specific account linking with explicit verified email consent; handle duplicate accounts and provider revocation. |
| [SAAS-013](../features/saas/README.md#saas-013) Device trust | hybrid | shared only | Add cryptographic device attestation/possession, token binding, expiry and lost-device revocation. |
| [SAAS-014](../features/saas/README.md#saas-014) Service accounts | local | shared only | Introduce workload identity credential issuance/rotation and restrict service account grants to purpose and environment. |
| [SAAS-015](../features/saas/README.md#saas-015) Role-based authorization | local | access | Make role assignment and resource checks consistent across direct service and capability APIs; protect privilege escalation. |
| [SAAS-016](../features/saas/README.md#saas-016) Attribute-based authorization | hybrid | access | Define typed attribute schema, source freshness, policy version and fail-closed evaluation; cache invalidation for changes. |
| [SAAS-017](../features/saas/README.md#saas-017) Permission policies | hybrid | access | Add versioned policy documents, decision explanations and deny precedence with change approval and audit. |
| [SAAS-018](../features/saas/README.md#saas-018) Account lockout | local | accounts | Use distributed per-account/IP controls with bounded cooldown and recovery path; prevent denial of service via lockouts. |
| [SAAS-019](../features/saas/README.md#saas-019) Tenant provisioning | hybrid | shared only | Make provisioning a resumable workflow with region, quota, seed data and compensating cleanup; bind external resource IDs. |
| [SAAS-020](../features/saas/README.md#saas-020) Tenant identification | local | shared only | Derive tenant exclusively from verified identity/domain mapping; validate membership and reserved namespaces. |
| [SAAS-021](../features/saas/README.md#saas-021) Tenant isolation | hybrid | shared only | Apply RLS to every protected table and role; enforce app row policy and verify cache/queue/blob isolation. |
| [SAAS-022](../features/saas/README.md#saas-022) Tenant context propagation | local | shared only | Propagate verified tenant/actor/correlation through async jobs, events and outbound calls; reject absent context. |
| [SAAS-023](../features/saas/README.md#saas-023) Tenant data residency | hybrid | shared only | Implement region-aware routing and data residency policy including storage, replicas, backups and external providers. |
| [SAAS-024](../features/saas/README.md#saas-024) Tenant offboarding | hybrid | shared only | Add concrete revocation/export/purge adapters and verify backup retention, quiescence, legal holds and external deletion evidence. |
| [SAAS-025](../features/saas/README.md#saas-025) Organizations | local | access | Define organization hierarchy, unique names, ownership and deletion constraints instead of generic CRUD alone. |
| [SAAS-026](../features/saas/README.md#saas-026) Workspaces | local | access | Enforce parent organization membership and workspace-level permissions, quotas and archival semantics. |
| [SAAS-027](../features/saas/README.md#saas-027) Projects | local | access | Add project parent constraints, lifecycle, quotas and per-project access policy. |
| [SAAS-028](../features/saas/README.md#saas-028) Teams | local | access | Enforce team membership, role bindings, naming and removal cascade policy. |
| [SAAS-029](../features/saas/README.md#saas-029) Membership management | local | access | Enforce unique membership pair, last-owner protection and invitation/role constraints. |
| [SAAS-030](../features/saas/README.md#saas-030) User invitations | local | shared only | Store invitation token hashed with expiry and intended email; validate acceptance and single-use transaction. |
| [SAAS-031](../features/saas/README.md#saas-031) Organization switching | local | shared only | Revalidate membership and role on switch, issue tenant-bound context and invalidate cached grants. |
| [SAAS-032](../features/saas/README.md#saas-032) Custom roles | local | shared only | Version custom role grants; enforce permission subset and dependent assignment updates. |
| [SAAS-033](../features/saas/README.md#saas-033) Impersonation controls | hybrid | access | Require reason, recent MFA, independent approval for sensitive scopes, short lifetime and audit. |
| [SAAS-034](../features/saas/README.md#saas-034) Plans and tiers | local | billing | Version plan prices/currency and entitlement snapshots; enforce immutable active price references. |
| [SAAS-035](../features/saas/README.md#saas-035) Subscriptions | local | billing | Enforce one active subscription per intended scope, provider linkage and unique lifecycle events. |
| [SAAS-036](../features/saas/README.md#saas-036) Subscription lifecycle | hybrid | billing | Post prorations to immutable financial ledger, configure timezone/month-end cycles and reconcile cancellation/renewal. |
| [SAAS-037](../features/saas/README.md#saas-037) Free trials | local | billing | Define trial eligibility per identity/tenant, expiration and transition to paid or restricted state. |
| [SAAS-038](../features/saas/README.md#saas-038) Usage metering | local | billing | Deduplicate usage events, support late events/window boundaries and durable aggregate reconciliation. |
| [SAAS-039](../features/saas/README.md#saas-039) Quotas | local | billing | Atomic quotas across replicas, reset windows and reserve/release for failed work. |
| [SAAS-040](../features/saas/README.md#saas-040) Entitlements | local | billing | Version entitlement snapshots per subscription and enforce at route and worker boundaries. |
| [SAAS-041](../features/saas/README.md#saas-041) Invoices | local | billing | Add invoice numbering, jurisdiction tax fields, immutable totals and credit-note lifecycle. |
| [SAAS-042](../features/saas/README.md#saas-042) Payment collection | hybrid | shared only | Cashfree default: enforce server-calculated amount/customer ownership and one active checkout per invoice; add customer session expiry, settlement and ambiguous 404 recovery policies. |
| [SAAS-043](../features/saas/README.md#saas-043) Payment methods | provider | shared only | Implement Cashfree mandate/token flow and provider-specific attach/list/detach with consent; retain Stripe tokenized methods; never collect PAN/CVV. |
| [SAAS-044](../features/saas/README.md#saas-044) Tax calculation | hybrid | shared only | Implement jurisdiction-specific GST/VAT determination, rounding, place of supply and invoice evidence; calculation alone is insufficient. |
| [SAAS-045](../features/saas/README.md#saas-045) Coupons and discounts | local | billing | Limit coupon redemption by customer, duration, usage cap and combinability; apply transactionally. |
| [SAAS-046](../features/saas/README.md#saas-046) Credits and wallets | local | billing | Use immutable double-entry ledger, unique posting keys, currency isolation and reversal accounting. |
| [SAAS-047](../features/saas/README.md#saas-047) Refunds | hybrid | shared only | Cashfree uses order-based refund with verified capture and reservation; add refund webhooks, partial refund settlement and provider dispute reconciliation; no blind retry. |
| [SAAS-048](../features/saas/README.md#saas-048) Dunning and retries | hybrid | shared only | Add Cashfree Subscriptions mandate authorization and charge adapter; retain Stripe recurring; recovery UI and dunning notification policy. |
| [SAAS-049](../features/saas/README.md#saas-049) Revenue metrics | local | shared only | Derive revenue from immutable settled ledger; distinguish gross/net, tax, currency and refunds. |
| [SAAS-050](../features/saas/README.md#saas-050) Webhooks for billing | provider | shared only | Cashfree verifies timestamp+raw HMAC and reads provider capture; add refund event processing, tenant routing, key rotation and dead-letter recovery; Stripe one-time webhook separate. |
| [SAAS-051](../features/saas/README.md#saas-051) Security scanner | local | shared only | Expand per-category coverage and rule accuracy; require complete engine evidence and independent triage. |
| [SAAS-052](../features/saas/README.md#saas-052) Runtime threat defender | local | shared only | Add edge WAF/DDoS and route-specific abuse policy, improve signal accuracy and fail-closed dependency behavior. |
| [SAAS-053](../features/saas/README.md#saas-053) Secrets management | hybrid | shared only | Use KMS-backed envelope keys, rotation versions, scoped access, secret expiry and audit without values. |
| [SAAS-054](../features/saas/README.md#saas-054) Encryption at rest | hybrid | shared only | Apply encryption to DB/blob/backups with key lifecycle and tenant separation; authenticated encryption with AAD. |
| [SAAS-055](../features/saas/README.md#saas-055) Encryption in transit | hybrid | shared only | Enforce TLS end-to-end, verified proxy identity, certificate renewal and internal mTLS where needed. |
| [SAAS-056](../features/saas/README.md#saas-056) HTTP security headers | hybrid | shared only | Use route-appropriate CSP/HSTS/permissions policy and prevent header overrides at proxy/app. |
| [SAAS-057](../features/saas/README.md#saas-057) CORS policy | hybrid | shared only | Validate exact origin, credentials, methods and preflight caching; avoid wildcard authenticated access. |
| [SAAS-058](../features/saas/README.md#saas-058) CSRF controls | hybrid | shared only | Bind anti-CSRF token to session, trusted origins and safe cookie settings; distinguish bearer-only routes. |
| [SAAS-059](../features/saas/README.md#saas-059) Rate limiting | hybrid | shared only | Tune route/actor/tenant/global budgets with shared state, trusted proxy and retry headers. |
| [SAAS-060](../features/saas/README.md#saas-060) Abuse detection | hybrid | shared only | Model abuse per route (signup, login, checkout), device/IP reputation and behavioral signals; add review feedback. |
| [SAAS-061](../features/saas/README.md#saas-061) Data retention | local | domains | Integrate governance policy with every collection and blob, legal holds and backups; schedule bounded sweeps. |
| [SAAS-062](../features/saas/README.md#saas-062) Data deletion | local | domains | Require explicit scope, legal hold and authorization; cascade external deletion and preserve required audit metadata. |
| [SAAS-063](../features/saas/README.md#saas-063) Consent management | local | shared only | Version consent purpose/text, timestamp and jurisdiction, support withdrawal propagation to processing systems. |
| [SAAS-064](../features/saas/README.md#saas-064) Privacy export | local | shared only | Produce approved subject-scoped export with pagination, redaction, expiry and delivery authorization. |
| [SAAS-065](../features/saas/README.md#saas-065) Audit trail | local | shared only | Use append-only durable audit with tamper evidence, access review, export and retention controls. |
| [SAAS-066](../features/saas/README.md#saas-066) IP allowlists | hybrid | shared only | Support CIDR, trusted proxies and route/tenant policies; no reliance on client forwarding header. |
| [SAAS-067](../features/saas/README.md#saas-067) IP denylists | hybrid | shared only | Support CIDR, expiry, provenance and safe emergency removal for deny rules. |
| [SAAS-068](../features/saas/README.md#saas-068) Security incident alerts | local | shared only | Connect incidents to SIEM, severity routing, escalation/SLA and immutable acknowledgement records. |
| [SAAS-069](../features/saas/README.md#saas-069) Vulnerability management | local | shared only | Link findings to source digest, asset, owner, severity, remediation and verified closure workflow. |
| [SAAS-070](../features/saas/README.md#saas-070) Compliance evidence | local | shared only | Version evidence with control mapping, immutable digests, retention and independent approval. |
| [SAAS-071](../features/saas/README.md#saas-071) Transactional email | hybrid | shared only | Validate templates, recipient ownership, opt-outs and provider idempotency; implement bounce/complaint callbacks. |
| [SAAS-072](../features/saas/README.md#saas-072) Bulk email | hybrid | shared only | Build bounded bulk fan-out and per-tenant rate/consent limits with progress and retry checkpoints. |
| [SAAS-073](../features/saas/README.md#saas-073) SMS | hybrid | shared only | Add regional sender registration/template constraints, phone normalization and delivery callback verification. |
| [SAAS-074](../features/saas/README.md#saas-074) Push notifications | hybrid | shared only | Add push provider adapters, token registration/revocation and per-device consent. |
| [SAAS-075](../features/saas/README.md#saas-075) In-app notifications | local | shared only | Add per-user ownership, read/unread counter and pagination with realtime updates. |
| [SAAS-076](../features/saas/README.md#saas-076) Notification templates | local | shared only | Version templates by channel/locale and validate allowed variables, escape HTML and preview safely. |
| [SAAS-077](../features/saas/README.md#saas-077) User notification preferences | local | shared only | Enforce preference ownership, default policy and mandatory transactional category exceptions. |
| [SAAS-078](../features/saas/README.md#saas-078) Delivery tracking | local | shared only | Normalize vendor statuses, dedup callbacks and expose redacted delivery history with retention. |
| [SAAS-079](../features/saas/README.md#saas-079) Notification retries | hybrid | shared only | Apply idempotent retry schedule, transient vs permanent classification and DLQ with operator replay. |
| [SAAS-080](../features/saas/README.md#saas-080) Notification opt-out | local | shared only | Implement one-click signed opt-out, consent audit and suppression propagation. |
| [SAAS-081](../features/saas/README.md#saas-081) Webhooks for notifications | hybrid | shared only | Implement vendor-specific signature verification, timestamp/replay handling and status transitions. |
| [SAAS-082](../features/saas/README.md#saas-082) Multilingual notifications | local | shared only | Implement locale fallback, template revision, ICU pluralization and channel escaping. |
| [SAAS-083](../features/saas/README.md#saas-083) Object storage | hybrid | shared only | Enforce tenant object ownership, encryption/versioning, multipart/streaming limits and lifecycle policy. |
| [SAAS-084](../features/saas/README.md#saas-084) File uploads | hybrid | shared only | Stream uploads with size/type checks, content sniffing and quarantine/malware scanner; prevent path traversal. |
| [SAAS-085](../features/saas/README.md#saas-085) Presigned download URLs | provider | shared only | Sign only authorized tenant object/version with bounded TTL; support download revocation where required. |
| [SAAS-086](../features/saas/README.md#saas-086) File metadata | local | shared only | Validate metadata schema, ownership, size/checksum and redact sensitive values. |
| [SAAS-087](../features/saas/README.md#saas-087) File versions | local | shared only | Implement version listing, restore, concurrency and retention with real object storage. |
| [SAAS-088](../features/saas/README.md#saas-088) Document management | local | domains | Define document schema, ACL, version linkage, state and storage lifecycle beyond CRUD. |
| [SAAS-089](../features/saas/README.md#saas-089) Import pipelines | local | domains | Use streaming validated import, per-row errors, dedup checkpoints and bounded transactions. |
| [SAAS-090](../features/saas/README.md#saas-090) Data export | local | domains | Stream large exports with field/row authorization, manifests, checksums, expiry and audit. |
| [SAAS-091](../features/saas/README.md#saas-091) Backup and restore | hybrid | shared only | Add physical DB PITR, object-store version restore, encrypted key recovery and restore approval. |
| [SAAS-092](../features/saas/README.md#saas-092) Data migrations | provider | shared only | Add versioned schema migration runner, locking, dry-run, rollback and cross-tenant data transformation plan. |
| [SAAS-093](../features/saas/README.md#saas-093) Full-text search | hybrid | domains | Use indexed tenant-scoped FTS with stable pagination, language configuration and relevance limits. |
| [SAAS-094](../features/saas/README.md#saas-094) CDN integration | provider | shared only | Bind CDN cache keys, tenant/domain ownership, cache purge idempotency and TLS control plane. |
| [SAAS-095](../features/saas/README.md#saas-095) Media processing | provider | shared only | Isolate media processing worker, enforce pixel/codec limits, content verification and output ACL. |
| [SAAS-096](../features/saas/README.md#saas-096) Data validation | local | shared only | Define versioned domain schemas, unknown-field policy and reusable typed DTOs on every entry point. |
| [SAAS-097](../features/saas/README.md#saas-097) Soft delete | local | domains | Implement soft-delete visibility on all reads, restore permissions and retention transition. |
| [SAAS-098](../features/saas/README.md#saas-098) Data archival | local | domains | Define archive transition, storage class, retrieval delay, integrity and legal holds. |
| [SAAS-099](../features/saas/README.md#saas-099) Data masking | local | shared only | Define field sensitivity classification and context-aware masking; ensure export/log paths obey it. |
| [SAAS-100](../features/saas/README.md#saas-100) Product events | local | shared only | Implement event schema version, dedup, consent and ingestion backpressure; durable batch ingestion. |
| [SAAS-101](../features/saas/README.md#saas-101) User identification | local | shared only | Resolve anonymous-to-known identity with consent, merge rules and audit; prevent identity collision. |
| [SAAS-102](../features/saas/README.md#saas-102) Group analytics | local | shared only | Version group membership/time dimensions and aggregate without leaking small groups. |
| [SAAS-103](../features/saas/README.md#saas-103) Funnels | local | shared only | Specify ordered event windows, distinct users and conversion rules; indexed query engine. |
| [SAAS-104](../features/saas/README.md#saas-104) Retention analysis | local | shared only | Define retention cohort timezone, return event and day/week boundaries; handle late events. |
| [SAAS-105](../features/saas/README.md#saas-105) Cohort analysis | local | shared only | Define cohort predicates and point-in-time membership, scheduled refresh and limits. |
| [SAAS-106](../features/saas/README.md#saas-106) Dashboards | local | shared only | Add dashboard ownership, typed widget query validation, sharing and revision conflict handling. |
| [SAAS-107](../features/saas/README.md#saas-107) Reports | local | shared only | Define bounded report query, permissions, async export and stable result schema. |
| [SAAS-108](../features/saas/README.md#saas-108) Scheduled reports | hybrid | shared only | Schedule report with timezone, misfire policy, idempotent delivery and recipient permissions. |
| [SAAS-109](../features/saas/README.md#saas-109) Custom metrics | local | shared only | Version metric definitions, aggregation types, units and cardinality budgets. |
| [SAAS-110](../features/saas/README.md#saas-110) Error tracking | local | shared only | Scrub stack traces and payloads, group by fingerprint, release/source maps and retention. |
| [SAAS-111](../features/saas/README.md#saas-111) Experiment analytics | local | shared only | Define assignment stability, exposure event dedup and statistical methodology; avoid peeking bias. |
| [SAAS-112](../features/saas/README.md#saas-112) Usage analytics | local | shared only | Reconcile usage analytics to metering, define time window and aggregation semantics. |
| [SAAS-113](../features/saas/README.md#saas-113) Background jobs | local | shared only | Enforce leased worker execution, bounded payloads, idempotent handlers and cancellation. |
| [SAAS-114](../features/saas/README.md#saas-114) Scheduled jobs | local | shared only | Implement cron/timezone and misfire rules, durable schedule and dedup across replicas. |
| [SAAS-115](../features/saas/README.md#saas-115) Job retries | local | shared only | Classify retryable errors, enforce max attempts and jitter; preserve idempotency. |
| [SAAS-116](../features/saas/README.md#saas-116) Dead-letter queue | local | shared only | Add DLQ access, redaction, search, reason and approved replay with original key. |
| [SAAS-117](../features/saas/README.md#saas-117) Workflow orchestration | hybrid | shared only | Version workflow definitions, validated DAG/steps, compensation, cancellation and crash recovery. |
| [SAAS-118](../features/saas/README.md#saas-118) Approval workflows | local | shared only | Require distinct approver, eligibility, expiry and immutable decisions; prevent self-approval. |
| [SAAS-119](../features/saas/README.md#saas-119) Business rules | local | shared only | Use bounded declarative rule DSL, type validation, version and decision audit; no arbitrary eval. |
| [SAAS-120](../features/saas/README.md#saas-120) Event-driven automation | hybrid | shared only | Route durable events to handlers with tenant scoping, subscription version and checkpointing. |
| [SAAS-121](../features/saas/README.md#saas-121) Webhook triggers | hybrid | shared only | Bind webhook source identity, signature and replay record to tenant; atomically enqueue trusted event. |
| [SAAS-122](../features/saas/README.md#saas-122) Idempotency | local | shared only | Use transactional business mutation + key fingerprint + response replay; expire keys only after safe retention. |
| [SAAS-123](../features/saas/README.md#saas-123) Outbox pattern | hybrid | shared only | Ensure atomic domain/outbox commit, bounded relay, retry/lease and consumer dedup. |
| [SAAS-124](../features/saas/README.md#saas-124) REST API patterns | local | shared only | Define stable REST envelope, status codes and versioned DTO/error contracts; avoid exception leakage. |
| [SAAS-125](../features/saas/README.md#saas-125) GraphQL APIs | hybrid | shared only | Apply per-field/row authorization, query depth/cost and batching to vetted GraphQL schema. |
| [SAAS-126](../features/saas/README.md#saas-126) OpenAPI specification | hybrid | shared only | Generate/version OpenAPI from actual routes and validate schema drift and security definitions. |
| [SAAS-127](../features/saas/README.md#saas-127) SDK clients | local | shared only | Generate schema-typed clients with auth, cancellation, error union and version compatibility. |
| [SAAS-128](../features/saas/README.md#saas-128) API versioning | local | shared only | Define supported versions, deprecation headers, routing and compatibility migration strategy. |
| [SAAS-129](../features/saas/README.md#saas-129) API pagination | local | domains | Use stable cursor over immutable sort key, bounded page size and tenant filter; handle deletion. |
| [SAAS-130](../features/saas/README.md#saas-130) API filtering | local | domains | Whitelist fields/operators, parameterize queries and cap nested filters and execution cost. |
| [SAAS-131](../features/saas/README.md#saas-131) API rate-limit headers | local | shared only | Align limit/reset/retry headers with shared limiter and gateway; expose only needed quota info. |
| [SAAS-132](../features/saas/README.md#saas-132) Developer portal | local | crud | Implement portal access, API docs onboarding, credential management and secure content rendering. |
| [SAAS-133](../features/saas/README.md#saas-133) API key scopes | local | shared only | Enforce API key scopes at each endpoint and worker; revoke cached grants and prevent wildcard elevation. |
| [SAAS-134](../features/saas/README.md#saas-134) Webhook signing | local | shared only | Version signature scheme, secret rotation overlap, timestamp tolerance and replay store. |
| [SAAS-135](../features/saas/README.md#saas-135) Webhook delivery | hybrid | shared only | Use signed outbound delivery, SSRF-safe destinations, bounded retries and DLQ with delivery history. |
| [SAAS-136](../features/saas/README.md#saas-136) Event bus | hybrid | shared only | Replace local-only bus with durable broker where required; define order, fan-out, consumer group and replay. |
| [SAAS-137](../features/saas/README.md#saas-137) Correlation IDs | local | shared only | Generate/validate correlation IDs, propagate through jobs and external calls; redact untrusted values. |
| [SAAS-138](../features/saas/README.md#saas-138) Error envelope | local | shared only | Define stable machine codes, HTTP mapping and validation issues; hide internal stack and secrets. |
| [SAAS-139](../features/saas/README.md#saas-139) Feature flags | local | shared only | Version feature flag configuration, tenant/subject context and safe default; audit changes. |
| [SAAS-140](../features/saas/README.md#saas-140) Percentage rollouts | local | shared only | Stable deterministic hash buckets and revision-aware rollout; define subject identity and rollback. |
| [SAAS-141](../features/saas/README.md#saas-141) A/B experiments | local | shared only | Version experiment allocation, exclusion, exposure recording and metrics integration. |
| [SAAS-142](../features/saas/README.md#saas-142) Environment configuration | local | shared only | Define typed environment config and secret references; reject production-insecure defaults. |
| [SAAS-143](../features/saas/README.md#saas-143) Tenant configuration | local | crud | Validate tenant settings schema, version and audit, use optimistic concurrency and cache invalidation. |
| [SAAS-144](../features/saas/README.md#saas-144) Remote configuration | local | crud | Implement signed/versioned config distribution and cache refresh with safe offline fallback. |
| [SAAS-145](../features/saas/README.md#saas-145) Plugins | hybrid | shared only | Implement trusted plugin registry, capability isolation, permission review and upgrade/uninstall lifecycle. |
| [SAAS-146](../features/saas/README.md#saas-146) Custom integrations | local | crud | Add typed integration credential store, health checks and tenant-bound lifecycle; secrets not in metadata. |
| [SAAS-147](../features/saas/README.md#saas-147) White labeling | local | crud | Define white-label assets, domain ownership and tenant-specific rendering; sanitize supplied content. |
| [SAAS-148](../features/saas/README.md#saas-148) Custom domains | hybrid | shared only | Verify DNS challenge, certificate issuance, routing ownership and cleanup on domain removal. |
| [SAAS-149](../features/saas/README.md#saas-149) Localization | local | shared only | Define locale negotiation, fallback, currency/number formatting and missing translation policy. |
| [SAAS-150](../features/saas/README.md#saas-150) Timezone handling | local | shared only | Use explicit IANA timezone, DST policy and UTC storage; avoid ambiguous local dates. |
| [SAAS-151](../features/saas/README.md#saas-151) Theme configuration | local | crud | Validate theme tokens, contrast and CSS safety; version settings and defaults. |
| [SAAS-152](../features/saas/README.md#saas-152) App branding | local | crud | Validate branding assets, MIME, dimensions and content; link to tenant object ACL. |
| [SAAS-153](../features/saas/README.md#saas-153) Maintenance mode | local | crud | Enforce maintenance policy at route/worker, scoped exceptions and expiry with audit. |
| [SAAS-154](../features/saas/README.md#saas-154) Structured logging | local | shared only | Structured logs with redaction, sampling, retention, correlation and sink backpressure. |
| [SAAS-155](../features/saas/README.md#saas-155) Distributed tracing | provider | shared only | Propagate W3C trace context, bounded sampling, OTLP export and redacted attributes. |
| [SAAS-156](../features/saas/README.md#saas-156) Request metrics | local | shared only | Use low-cardinality metrics, histograms and distributed aggregation; distinguish tenant-safe views. |
| [SAAS-157](../features/saas/README.md#saas-157) Application health | local | shared only | Separate liveness from readiness and expose minimal health response; prevent internal data leakage. |
| [SAAS-158](../features/saas/README.md#saas-158) Readiness checks | local | shared only | Check real DB/broker/provider readiness with deadline and startup/shutdown states. |
| [SAAS-159](../features/saas/README.md#saas-159) Circuit breaker | local | shared only | Tune breaker thresholds, half-open concurrency and per-provider isolation; instrument transitions. |
| [SAAS-160](../features/saas/README.md#saas-160) Retry with backoff | local | shared only | Retry only safe/idempotent operations, classify errors, cap exponential jitter and honor cancellation. |
| [SAAS-161](../features/saas/README.md#saas-161) Timeouts | local | shared only | Propagate AbortSignal to I/O and handlers; late effects must reconcile and never double-respond. |
| [SAAS-162](../features/saas/README.md#saas-162) Bulkheads | local | shared only | Set per-tenant/provider concurrency bulkheads, bounded queues and load shedding. |
| [SAAS-163](../features/saas/README.md#saas-163) SLO and SLI | local | shared only | Define SLI denominator, latency/error windows, burn-rate alerts and source of truth. |
| [SAAS-164](../features/saas/README.md#saas-164) Alerting | hybrid | shared only | Connect alert provider, escalation, cooldown, ownership and incident acknowledgement. |
| [SAAS-165](../features/saas/README.md#saas-165) Deployment pipelines | provider | shared only | Implement concrete deployment workflow, environment approval, artifact digest, health gate and rollback. |
| [SAAS-166](../features/saas/README.md#saas-166) Environment provisioning | provider | shared only | Implement IaC plan/apply/destroy drivers, state lock, cost/quota and approvals; no arbitrary commands. |
| [SAAS-167](../features/saas/README.md#saas-167) Horizontal scaling | provider | shared only | Validate HPA min/max, resource metrics, cooldown, tenant budget and rollback. |
| [SAAS-168](../features/saas/README.md#saas-168) Disaster recovery | provider | shared only | Implement physical PITR and object recovery orchestration; signed evidence and RTO/RPO criteria. |
| [SAAS-169](../features/saas/README.md#saas-169) Graceful shutdown | local | shared only | Drain HTTP/realtime/jobs and close providers with deadlines; readiness false before accepting new work. |
| [SAAS-170](../features/saas/README.md#saas-170) Configuration validation | local | shared only | Validate all config sections and dependency combinations; fail production insecure or missing required settings. |
| [SAAS-171](../features/saas/README.md#saas-171) Comments | local | crud | Validate comment parent ACL, sanitization, edit/delete ownership and moderation. |
| [SAAS-172](../features/saas/README.md#saas-172) Activity feeds | local | shared only | Generate append-only activity from domain events, pagination and field visibility. |
| [SAAS-173](../features/saas/README.md#saas-173) Task assignments | local | business | Enforce assignee membership, state transitions, due dates and notifications. |
| [SAAS-174](../features/saas/README.md#saas-174) Approval history | local | business | Link approval history to immutable request/decision and resource visibility; redact evidence. |
| [SAAS-175](../features/saas/README.md#saas-175) Shared resources | local | crud | Enforce resource sharing permission, grantee validity, expiry and revocation on reads. |
| [SAAS-176](../features/saas/README.md#saas-176) Contacts and accounts | local | crud | Define contacts/account schema, dedup, ownership and consent/PII lifecycle. |
| [SAAS-177](../features/saas/README.md#saas-177) User directories | local | business | Limit directory attributes to role and tenant; pagination and search privacy. |
| [SAAS-178](../features/saas/README.md#saas-178) Helpdesk tickets | local | business | Define ticket workflow, requester/agent ACL, SLA timers and notifications. |
| [SAAS-179](../features/saas/README.md#saas-179) Feedback collection | local | crud | Validate feedback ownership/consent, spam protection, redaction and retention. |
| [SAAS-180](../features/saas/README.md#saas-180) Admin console | hybrid | business | Implement authorized admin UI/aggregate APIs, pagination, redaction and scoped operational actions. |
| [SAAS-181](../features/saas/README.md#saas-181) Usage policies | local | crud | Version usage policy definitions, enforce at request/worker and audit changes. |
| [SAAS-182](../features/saas/README.md#saas-182) Data ownership transitions | hybrid | business | Require ownership transfer target membership, approval and atomic dependent ACL updates. |
