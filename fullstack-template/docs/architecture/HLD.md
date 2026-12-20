# High-level design — Sapling Fullstack

```mermaid
flowchart LR
 Browser[Browser / React SPA] -->|HTTPS /api| Edge[Nginx / ingress]
 Edge --> Web[Static React assets]
 Edge --> API[Express API]
 API --> Mongo[(MongoDB)]
 API --> Redis[(Redis / Valkey)]
 API --> Queue[BullMQ]
 Queue --> Worker[Background worker]
 API --> OTel[OpenTelemetry Collector]
 API --> Metrics[Prometheus]
 OTel --> Tempo[Tempo]
 Metrics --> Grafana[Grafana]
 Browser -. optional .-> Sentry[Sentry]
```

## Packaging
- `apps/web`: React SPA, router, auth/session provider, data fetching, theme, localization, dashboard, tasks, audit.
- `apps/api`: Express bootstrap, configuration, domain modules, persistence, auth, monitoring, worker.
- `packages/contracts`: Zod schemas and TypeScript API types shared by both apps.
- `docker`, `deploy`, `observability`: local and production environment infrastructure definitions.

## Trust boundaries
1. Browser receives only public configuration. The session is in an HttpOnly cookie scoped to `/api`.
2. Express authenticates each privileged call and resolves the tenant from the verified session.
3. MongoDB task queries include tenant scoping, even for individual IDs.
4. Redis and MongoDB must not be reachable directly from the public Internet.
5. Observability credentials and tokens are server-only; never bundle them into React.

## Main request path
Browser -> `/api/v1/auth/csrf` -> signed CSRF token -> login/register -> secure cookie -> GET `/api/v1/tasks` -> `requireAuth` -> tenant filter -> MongoDB -> JSON response.

## Operational context
OpenTelemetry is a configurable exporter; Prometheus metrics are protected by a bearer token. Log shipping from stdout, PagerDuty/alert delivery, managed secrets, and regional cloud resources are environment-dependent integrations and are not silently provisioned.
