# Production promotion runbook

The application code and CI fixtures are not permission to deploy or charge customers.
Run the following checks in a disposable staging environment with synthetic tenants and
provider test accounts. Record commit SHA, environment, timestamp, evidence and reviewer
for every gate. Never publish secrets, browser state, payment credentials or raw provider payloads.

## Before rollout

- Review the OpenTofu plan, network CIDRs, provider lockfile, WAF ownership, TLS termination,
  IAM roles, database RLS grants, egress destinations and resource costs. Require approval.
- Apply migrations using a separate migration role. Verify non-owner runtime readiness.
  Keep a tested backup and a forward-compatible migration/rollback plan.
- Build and scan pinned API and edge images. Configure provider and session secrets using
  workload identity and the secret delivery mechanism. Do not mount migration credentials.
- Render and validate Kubernetes workloads and optional egress policies. Run a server-side
  dry-run, then stage deployment with controlled rollout and readiness gates.
- Register issuer callbacks and create a read/write owner and read-only viewer in the
  same synthetic tenant. Use separate browser contexts; also test a different tenant.

## Browser acceptance

In deploy/ run npm install and npx playwright install chromium. Use the approved staging
identity login UI (including MFA if required) to obtain two separate Playwright storage-state
files outside the repository. Restrict file access and delete them after the test.

Set PROJECT_ACCEPTANCE_CONFIRM=disposable-staging, PROJECT_STAGING_ORIGIN to the exact HTTPS
staging origin, PROJECT_EXPECTED_TENANT to the synthetic tenant and PROJECT_OWNER_STORAGE_STATE
and PROJECT_VIEWER_STORAGE_STATE to the two local file paths. Run npm run test:browser.
The test creates one synthetic project, checks persistence, verifies same-tenant RBAC and
CSRF denial, and signs out the owner. Do not run against customer data. Separately exercise
initial issuer login and MFA, refresh across two API replicas and expiry. The repository
also contains real Kingsman token and live PostgreSQL regression tests.

## Failure and provider evidence

- Run controlled API/worker restart and database interruption in staging. Verify readiness
  fails closed, retries retain their keys, no resource or charge is duplicated, and recovery
  resumes after connectivity returns.
- Exercise notification provider rejection, timeout, retry and dead-letter requeue with
  synthetic verified addresses. Verify opt-out suppression, consent and duplicate handling.
- In Stripe test mode, complete hosted setup, verify accepted terms, reject wrong customer,
  malformed and duplicate webhooks, and test success, decline and requires-action outcomes.
  Reconcile ambiguous attempts through the provider. Do not use live keys in this exercise.
- Confirm WAF and per-actor/tenant limits with an approved load profile, including shared
  NAT behavior. Prove the private API cannot bypass ingress. Record measured p95 and errors.
- Verify collector receives project-api and project-worker traces, metrics and logs.
  Check the Prometheus names used in observability-rules.yaml and the dashboard; confirm
  sanitized log contents, simulate controlled 5xx/worker failure in staging and verify alerts
  fire and recover. Ensure dashboard and collector access are restricted.
- Restore a backup into a disposable database and verify application readiness and tenant
  isolation. Record recovery time and data loss against the approved RTO/RPO.

## Rollback and release

Stop the rollout if readiness, security checks, provider reconciliation or SLOs fail.
Rollback application images to a reviewed compatible version; do not blindly reverse
database migrations or delete payment/notification history. Pause recurring workers and
reconcile in-flight external effects before resuming. Review provider, data and security
evidence independently before approving release. A green CI is necessary, not sufficient.
