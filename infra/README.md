# Shared infrastructure and operations

This is the single repository-level home for infrastructure. It does not replace application-specific deployment assets in [the Starter template](../templates/starter/README.md).

| Path | Responsibility |
| --- | --- |
| [opentofu/aws](opentofu/aws/README.md) | Shared AWS network, EKS, data and ingress baseline |
| [docker](docker) | Isolated browser-capable quality runner image |
| [helm/sapling-quality](helm/sapling-quality) | Scheduled quality runner, suspended by default |
| [kubernetes](kubernetes) | Namespace, read-only runner RBAC, one-off Job, isolated target and explicitly approved chaos references |
| [operations](operations) | PostgreSQL logical backup and disposable restore verification |
| [Starter deployment](../templates/starter/deploy) | Application-owned Dockerfiles, Compose, Helm, migrations and runtime configuration |

## Shared capability API

[`@saplings/infra`](../packages/infra/README.md) owns workload validation, deterministic rendering and the shared reference plan contract. The console consumes the renderer directly; MCP exposes canonical reference plans and generated category templates consume the package through `pnpm infra:plan`. The Starter uses the same API. This is not a cloud execution engine; existing application Helm and OpenTofu validation remain required.

## Consolidation and migration

- The root `examples` symlink is gone. Use `templates/starter/examples/` in checkout commands; package-owned examples and MCP-generated logical bundle paths are not removed.
- `deploy/kubernetes/api.example.yaml` moved to `infra/kubernetes/api.example.yaml`. It is a standalone API/worker reference, not the complete application chart. Prefer the Starter Helm chart for a complete application deployment.
- The PostgreSQL backup and restore scripts moved from `deploy/operations/` to `infra/operations/`. Run them with Bash; see [release validation](../docs/RELEASE_VALIDATION.md) for credentials, disposable-target confirmation and evidence requirements.
- The duplicate `infra/kubernetes/runner-cronjob.yaml` is retired. Its 90-minute deadline, history limits, resources and suspended scheduling are now represented by the Helm chart. If the old CronJob was installed, review and remove that legacy resource before enabling the chart; never schedule two identical workloads.
- The raw one-off Job and the isolated test-target deployments remain because they support different validation journeys. Neither is a substitute for the full Starter chart.
- The root Compose entry point still includes the canonical Starter Compose file. Use the Starter guide for durable application startup.

## Validation

From the repository root:

```bash
node scripts/check-starter-layout.mjs
bash scripts/check-starter-helm.sh
bash scripts/check-quality-helm.sh
tofu -chdir=infra/opentofu/aws fmt -check -recursive
tofu -chdir=infra/opentofu/aws init -backend=false -input=false
tofu -chdir=infra/opentofu/aws validate
docker compose config --quiet
```

The commands validate configuration and render manifests; they do not provision cloud resources or run destructive experiments. Configure required local Compose variables before rendering. Review immutable images, secret references, trusted TLS, network policies, target isolation, storage, backup evidence and approvals before deploying. Do not run quality or chaos workloads against production.

See the [quality deployment runbook](../docs/quality/operations/DEPLOYMENT.md) and the AWS baseline README for detailed prerequisites.
