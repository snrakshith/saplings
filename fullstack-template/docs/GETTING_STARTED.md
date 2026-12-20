# Getting Started — full stack

## System requirements
Node.js 22+, npm 10+, Docker Compose (for MongoDB and Redis). On Kubernetes: Helm 3 and a cluster with an ingress controller and secrets provisioner.

## Choose one local mode
**A. Everything in Docker:** `cp .env.example .env`, replace secrets, run `npm run docker:up`, open http://localhost:8080. Browser and API share an origin through Nginx.

**B. Host dev:** `cp .env.local.example .env`, replace secrets, `npm install`, `npm run infra:up`, `npm run dev`, open http://localhost:5173. Vite proxies `/api` to port 4000. Restart API after changing .env.

The workspace schema is automatically created by Mongoose for local development (production `autoIndex` is off). Production migrations/index rollout should be handled by controlled deployment scripts.

For optional local demonstration data, run `npm run seed:dev -w @sapling/api` (development only), then sign in as `demo@sapling.local` with `demo-only-password-2026`. Never use this account on a public deployment.

## Try the application
1. Select **Create an account**, submit name, email and a 12+ character password.
2. You become the owner of a new isolated tenant automatically.
3. Add a task, change its status, see the dashboard update.
4. Open **Activity** to inspect the audit trail. Change theme and locale in **Settings**.
5. Sign out. Refresh; you'll be redirected to login.

## Environment variables
| Name | Scope | Purpose |
|---|---|---|
| MONGODB_URI | API | MongoDB connection URI |
| JWT_SECRET | API | >=32 chars for signing JWT and CSRF token |
| METRICS_TOKEN | API | >=32 chars for Prometheus bearer authentication |
| COOKIE_SECURE | API | Must be true with production HTTPS |
| WEB_ORIGIN | API | Approved browser origin |
| REDIS_URL | API/worker | Cache and BullMQ Redis connection |
| CACHE_ENABLED | API | Cache task lists for 15s |
| QUEUE_ENABLED | API/worker | Send task domain jobs |
| OTEL_ENABLED | API | Start OpenTelemetry SDK |
| OTEL_EXPORTER_OTLP_ENDPOINT | API | OTLP HTTP endpoint root |
| VITE_API_BASE | Browser | Public same-origin API route (not a secret) |
| VITE_SENTRY_DSN | Browser | Optional public Sentry DSN |
| VITE_ENABLE_PWA | Browser | Optional offline-only shell |

## Development commands
- `npm run build`: compile contracts, API, then UI.
- `npm run typecheck`: contracts/API/UI static type checking.
- `npm run test`: API and React Vitest suites.
- `npm run e2e`: Cypress browser flow against running services.
- `npm run dev -w @sapling/api`: API hot reload (after building contracts).
- `npm run storybook -w @sapling/web`: component explorer.

## Troubleshooting
- **Mongo connection failed:** verify `infra:up` and use `localhost` in host mode vs `mongo` in container mode.
- **403 CSRF:** request `/auth/csrf` again and submit the new `x-csrf-token`; the UI handles this automatically.
- **Cookies missing:** match WEB_ORIGIN with your browser origin; on HTTP localhost COOKIE_SECURE must be false.
- **Module @sapling/contracts missing:** run `npm run build -w @sapling/contracts`.
- **Docker build fails:** check available external package registry connectivity and version compatibility.
