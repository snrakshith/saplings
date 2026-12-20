# Product requirements — Sapling Fullstack Template

## Problem
Teams repeatedly assemble authentication, CRUD patterns, validation, telemetry, CI/CD, operational configuration, and responsive application UI when starting full-stack products.

## Audience
TypeScript teams creating web-based B2B SaaS applications, internal tools, customer portals, and APIs.

## Scope and goals
- A runnable React/Vite client and Express/Mongoose API, built together in an npm-workspaces repository.
- A complete representative flow: register a tenant owner, sign in with an HttpOnly session, create/list/update/delete tenant-scoped tasks, and inspect an audit trail.
- Typed contracts shared between browser and server.
- Four previously discussed phases delivered together: baseline, production engineering, advanced primitives, and deployment/platform conventions.
- Local development and containerized evaluation; Kubernetes/Helm deployment examples for a real infrastructure environment.

## Functional requirements
| ID | Requirement | Implementation |
|---|---|---|
| FR-01 | Register and sign in | `/auth/register`, `/auth/login`, React auth screens |
| FR-02 | HttpOnly sessions and CSRF protection | signed JWT cookies and signed double-submit tokens |
| FR-03 | Tenant isolation | tenant ID stored in signed account context and always scoped in task queries |
| FR-04 | Task create/list/update/delete | typed API handlers, React table, status changes and creation form |
| FR-05 | Audit history for owner | `AuditModel`, `/audit`, Activity page |
| FR-06 | UI personalization | light/dark themes, EN/ES sample locale provider |
| FR-07 | Typed validation | Zod shared schemas and React Hook Form integration |
| FR-08 | Monitoring | Pino JSON logs, Prometheus endpoint, OpenTelemetry exporter hook, Web Vitals, Sentry adapter |
| FR-09 | Async processing | BullMQ event queue and independently deployable worker |
| FR-10 | API reference | OpenAPI endpoint plus development-only Swagger UI |

## Nonfunctional requirements
- Secure-by-default browser sessions, controlled CORS, rate limits, input size ceilings, privacy-sensitive telemetry defaults.
- API health checks suitable for container orchestrators.
- Reproducible code structure and documented environment secrets.
- Responsive dashboard with keyboard-focused controls.
- Structured checks for type safety, unit tests, E2E browser tests, container builds.
- Deployment manifests with resource limits, autoscaling and disruption budgets.

## Acceptance criteria
1. Docker Compose starts the MongoDB, Redis, API, worker, and Nginx web services with valid secrets.
2. A browser can register and perform the task flow without exposing session tokens to JavaScript.
3. One account cannot access another account's task documents by ID.
4. An untrusted CSRF token blocks state-changing requests.
5. `/health/ready` fails when mandatory dependencies fail.
6. Tests and builds complete in a network-connected CI environment with dependencies installed.
7. Before a real public launch: lock dependency versions, validate deployment and run a security review (see gaps-improvements).

## Not included in the sample product
Full enterprise SSO, email confirmation/password reset, billing, invitations, file upload, event-driven transactional outbox, multi-region disaster recovery, production secrets provisioning, cloud vendor infrastructure, or audited compliance certification. Extension points and conventions are present; these domain products are not silently assumed complete.
