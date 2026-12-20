# Gaps, known limitations, and release-hardening checklist

All four architectural **areas** are represented in one delivered template, rather than a phased implementation roadmap. However, not every enterprise feature is fully implemented or deployable with no credentials. This file explicitly separates usable code from adapters and production follow-up work.

## Included as functioning sample code (subject to installation/testing)
- React registration/login, responsive shell, dashboard, CRUD task UI, audit page, theme and English/Spanish example translations.
- Shared contracts, API validation, cookie authentication, signed CSRF, tenant-scoped MongoDB data access.
- API health probes, standardized errors, request IDs, structured logs, protected Prometheus histogram endpoint.
- Redis TTL cache adapter, BullMQ event worker, retry/circuit-breaker/bulkhead primitives.
- Optional OpenTelemetry trace export, optional Sentry capture, Web Vitals, optional static offline fallback.
- Dockerfiles, local Compose, Helm chart, Terraform ECR resources, CI workflow, test examples, runbooks.

## Limitations requiring validation or deeper implementation
1. **Offline generation:** No dependency install, typechecking against installed packages, integration run, image build or Cypress execution was possible. No npm lockfile generated. Verify before production use.
2. **Source preservation:** This is a new consolidated repository informed by the original public templates, not a direct merge retaining original source/history.
3. **Cache consistency:** Task list Redis TTL cache uses a generation key to invalidate on writes; verify race behavior and cache durability under actual load before adoption.
4. **Distributed abuse prevention:** express-rate-limit uses local memory. Use Redis store and per-account limits across replicas.
5. **Audit reliability:** Audits and queue events happen after task writes, not within a transaction/outbox. Implement transactional outbox for correctness under faults.
6. **Session security:** Short-lived cookie sessions without refresh rotation, server-side revocation, email verification, SSO or MFA. Integrate a managed identity provider for enterprise authentication.
7. **Feature flags:** Typed static adapter, not a remote evaluation/experimentation service.
8. **i18n:** Sample EN/ES strings, not complete locale/message extraction, ICU formatting, RTL or translation management.
9. **PWA:** Static-only offline fallback opt-in. No offline writes or private-data cache. SSR intentionally excluded from a Vite SPA.
10. **Observability:** Grafana/Tempo/Prometheus configuration present. Browser Sentry requires a DSN; traces require collector. No complete Docker log shipper/Loki pipeline or alert notification routing.
11. **OpenAPI:** OpenAPI document describes endpoints at summary level; request/response schema generation should be automated from Zod before publishing SDKs.
12. **Cypress/Storybook/Lighthouse:** Examples exist; expand visual baselines, full accessibility audits and regression budgets for your product.
13. **Operations:** Helm chart is a starting point; deploy real cluster networking, backup, secrets controller, canary delivery, HPA metric server and rollback practice.
14. **Release assurance:** Add SBOM generation, signing/provenance, lockfile-based npm ci, third-party license verification and full security assessment.
15. **Data scalability:** Add task paging UI beyond 100 items, indexes/profiling plan, cache invalidation and larger-tenant load tests.

## Production release gate
Do **not** label the template production-certified until `npm install`, `npm run verify`, Docker build, Cypress, dependency audit, tenant-security integration tests and deployment smoke checks complete successfully in an actual environment with protected secrets and TLS.
