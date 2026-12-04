# Deployment — Local, Docker, CI and Kubernetes

## Local

Use the Node version pinned in `.node-version`, install dependencies, `pnpm run build`, run sample API (`pnpm run dev:api`) and Vite frontend (`pnpm run dev:web`), build web assets, then execute quality suites via the CLI. Missing native engines must be installed explicitly. The browser automation dependency does not automatically install browser binaries.

## Docker

- `templates/starter/deploy/Dockerfile.api` builds the Starter API and worker.
- `templates/starter/deploy/Dockerfile.web` builds the Starter web app and same-origin proxy.
- `packages/infra/docker/Dockerfile.runner` builds the separate quality runner.

Use the [Saplings Starter guide](../../../templates/starter/README.md#run-the-durable-stack) to run the full stack. Keep the quality runner and its staged workloads separate from application deployment.

For reproducible deployments, use the checked-in `pnpm-lock.yaml` with `pnpm install --frozen-lockfile`, replace example image tags with immutable digests, and maintain an SBOM and patch cadence.

## GitHub Actions

- `.github/workflows/quality-pr.yml`: install/build/sample app start/Playwright install/PR profile/report upload. This is intended as an example and must be validated in your CI environment.
- `.github/workflows/quality-scheduled.yml`: intentionally **does not auto-run dangerous/external nightly tests** until isolated cluster, prerequisites and secrets are configured. This prevents a deceptive or unsafe scheduled job.

Important: GitHub Actions default `ubuntu-latest` runner does not include k6, Chaos Mesh, ZAP and Kubernetes access automatically. Use dedicated runner images and cluster auth when enabling these profiles.

## Kubernetes

1. `kubectl apply -f packages/infra/kubernetes/namespace.yaml`
2. Build, publish and substitute your immutable image references in `example-deployments.yaml` and runner manifests.
3. Apply example Deployment, Service, PDB and HPA (requires cluster resource metrics).
4. Apply read-only test-runner RBAC.
5. Deploy a runner Job for safe profiles. Do not mount Kubernetes admin credentials into browser-only Jobs.
6. For chaos/recovery, provision a separate, approved mutation-capable service account and ephemeral environment; enable `--allow-destructive` and config flag.

```bash
kubectl apply -f packages/infra/kubernetes/example-deployments.yaml
kubectl apply -f packages/infra/kubernetes/runner-rbac.yaml
kubectl apply -f packages/infra/kubernetes/runner-job.yaml
kubectl logs -n sapling-quality job/sapling-quality-pr
```

Scheduled quality runs use only `packages/infra/helm/sapling-quality/`. The chart preserves the suspended default, bounded execution deadline and history limits. Render it with `helm template quality packages/infra/helm/sapling-quality`, configure an approved registry image, namespace, service account, trusted TLS and target URLs, and review before installation. The old raw `runner-cronjob.yaml` is retired; do not run two schedulers. The one-off Job, namespace and read-only RBAC remain separate. See [infrastructure ownership and migration](../../../packages/infra/README.md). These are reference assets, not cluster certification.

## Secrets and persistence

Do not commit credentials in quality config. Bind API tokens from CI secret stores or Kubernetes Secrets at execution time. `quality-results/` is ephemeral by default; configure an artifact uploader/object store or PVC for report retention. Use redaction before publishing JUnit/HTML artifacts and screenshots.

## Quality policies

- PR: inexpensive, fast, safe checks.
- Main: regular load/visual/contract checks where prerequisites exist.
- Nightly: heavier stress/spike/soak, leak analysis and network fault suites only in isolated test environments.
- Release: exhaustive planned profile, with external reviewed recovery drills and manual approvals for destructive experiments.
- Production: passive/field monitoring only by default; no automatic destructive suites.
