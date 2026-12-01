# __SAPLINGS_APP_NAME__

Saplings project-management development reference. The React UI connects to a loopback Node API.
Token-authenticated fixtures, SDK tenant/RBAC checks, project creation/listing, audit history,
a local subscription trial and in-app notification delivery are wired. The demo uses volatile
storage, cannot run in production, and does not collect payments.

## Workflow

1. Review docs/capability-evidence.json and exact-version declarations.
2. Replace the local fixture authenticator with Kingsman verified authentication and a durable SDK store.
3. Extend the existing project routes with domain-specific resource policies and idempotent writes.
4. Integrate billing plans, entitlements, provider subscription lifecycle and verified idempotent webhooks.
5. Connect the frontend form, grid and dashboard to authenticated endpoints. Keep tokens out of logs.
6. List tenant-filtered audit events and deliver notifications through durable workers.
7. Run Vitest/Playwright, source and dependency scanning, and negative tenant tests.
8. Adapt the bundled AWS, Helm and Kubernetes references; validate plans and obtain approval before apply.

Use the MCP tools configure_auth, configure_gateway, configure_billing, generate_quality_config,
generate_pipeline, generate_aws_infra, generate_helm_chart and generate_kubernetes to obtain
the canonical reference files. These are previews, not configured production resources.

## Local smoke

Run npm install and npm test in backend, then set PROJECT_DEMO_OWNER_TOKEN and
PROJECT_DEMO_VIEWER_TOKEN to distinct securely generated random values of at least 32 characters.
Run npm start in backend and npm install / npm run dev in frontend. Sign in with one of the
configured tokens; the owner and viewer belong to separate tenants. Do not expose the demo externally.
Verify npm versions exist before installing. No generated command executes automatically.
