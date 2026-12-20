# Sapling Fullstack Template

![TypeScript](https://img.shields.io/badge/TypeScript-monorepo-3178c6) ![Node](https://img.shields.io/badge/Node-22-5fa04e) ![React](https://img.shields.io/badge/React-19-61dafb)

A **single TypeScript full-stack starter** built around React/Vite and Express/Mongoose, inspired by the architectural goals of the public `snrakshith/react-template` and `snrakshith/node-template` repositories. It is a new consolidated implementation, **not a git-history-preserving fork** of those repositories.

## What runs
- Secure session-based registration/sign-in with HttpOnly cookie, signed CSRF token and logout.
- Tenant-isolated task CRUD, status updates, cursor pagination, and audit history.
- Responsive React dashboard, themes, locale sample, error boundaries, forms, typed React Query API client and Storybook component.
- MongoDB persistence, Redis cache adapter, BullMQ worker, JSON logs, Prometheus metrics, optional OpenTelemetry trace export and browser Web Vitals/Sentry adapter.
- Docker/Compose, Kubernetes Helm chart, example AWS ECR Terraform, GitHub Actions, and testing examples.

## Quick start (full Docker stack)
Requirements: Docker Engine + Compose and a terminal.

```bash
cp .env.example .env
# Edit JWT_SECRET and METRICS_TOKEN with strong, distinct values.
docker compose -f docker/compose.yaml up --build -d
# App: http://localhost:8080
# Health: http://localhost:4000/health/ready
```

Register an account, create a task, change status, then inspect Activity. Stop: `docker compose -f docker/compose.yaml down`. Compose uses development HTTP cookies and unauthenticated local MongoDB/Redis and is **not** a public production deployment.

## Quick start (Vite + Express on host)
Requirements: Node.js >=22, npm, Docker.

```bash
cp .env.local.example .env
npm install
npm run infra:up
npm run dev
# React: http://localhost:5173
# API: http://localhost:4000
# Swagger (development only): http://localhost:4000/docs
```

For local dev, `.env` uses `localhost` services; for full Docker Compose, copy `.env.example` instead (the API runs inside the container network).

## Quality checks
```bash
npm run typecheck
npm run test
npm run build
npm run e2e  # API and Vite must already be running
npm run format:check
```

## Layout
```text
apps/api/              Express API, Mongoose, workers, instrumentation, auth
apps/web/              React/Vite UI, Storybook, Cypress, accessibility examples
packages/contracts/    Shared Zod schemas + HTTP types
docker/                Multi-stage images, Nginx and local Compose
observability/         OpenTelemetry, Prometheus, Grafana, Tempo and SLOs
deploy/                Helm/Kubernetes chart and AWS ECR Terraform example
scripts/               Setup, QA, security, release, observability utilities
tests/                 Fullstack integration, security, perf and contract checks
docs/                  PRD, HLD, LLD, operations, security, testing, gaps
.github/workflows/     PR quality/build and E2E pipelines
```

## Security defaults and required production changes
- JWT session cookie is HttpOnly, SameSite=Lax, Path=/api, 30m expiration. Mutations validate signed double-submit CSRF token and configured Origin.
- Strong secrets are mandatory, with production COOKIE_SECURE=true. CORS is locked to `WEB_ORIGIN`.
- API role and tenant scoping happens on the server. UI guards are not security boundaries.
- Prod needs a managed TLS endpoint, authenticated/replicated MongoDB, Redis access control, centralized log shipping, backups, immutable image tags, real secrets management, and a security review.
- Browser Sentry and API OTEL collection are **opt-in**, without credentials baked in.
- The client PWA offline shell is **opt-in**, never caches API or authentication responses. SSR is a separate framework choice.

## Offline build transparency
This package was authored in an environment where the package registry and GitHub clone network were inaccessible. `node_modules`, runtime-tested images and a resolved npm lockfile are **not** included; the source, configuration and example tests are. Run `npm install`, commit the generated `package-lock.json`, then run CI and Docker validation in your environment before treating this as production-certified.

## Documentation
Start with [Getting Started](docs/GETTING_STARTED.md), [PRD](docs/PRD.md), [HLD](docs/architecture/HLD.md), [LLD](docs/architecture/LLD.md), [Security](docs/security/THREAT_MODEL.md), [Deployment](docs/deployment/RUNBOOK.md), [Testing](docs/testing/TEST_PLAN.md), [Gaps & Improvements](docs/gaps-improvements.md).

## Original design references
- https://github.com/snrakshith/node-template
- https://github.com/snrakshith/react-template

MIT-licensed new template. See LICENSE.
