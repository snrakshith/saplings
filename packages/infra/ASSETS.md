# Infrastructure asset ownership

`packages/infra` is the only checked-in home of shared infrastructure. No root infra directory or compatibility symlink is required.

| Directory | Responsibility |
| --- | --- |
| [opentofu/aws](opentofu/aws/README.md) | Composable AWS network, EKS, data, WAF and flow logs |
| [opentofu/state-bootstrap](opentofu/state-bootstrap/README.md) | Encrypted state bucket, key and lock table |
| [helm/saplings-app](helm/saplings-app/README.md) | Durable API, web, worker and isolated setup Jobs |
| [helm/sapling-quality](helm/sapling-quality) | Suspended quality scheduler |
| [docker](docker) | Browser-capable quality runner image |
| [kubernetes](kubernetes) | Namespace, RBAC, one-off Job, test targets and chaos references |
| [operations](operations) | PostgreSQL backup, restore and reviewed telemetry chart rendering |
| [telemetry](telemetry/README.md) | Production observability stack prerequisites and qualification |
| [security](security) | Canonical fail-closed scanner evidence validation |
| [secrets](secrets/README.md) | Native Infisical operator setup and rotation |

The explicit `assets.json` allowlist drives MCP and console asset catalogs and the npm package's Node-only asset API. Generated consumer paths are relative to the destination application; they are not repository checkout paths. Application-specific Dockerfiles, Compose, migration implementations and runtime configuration remain with the owning template.

## Validation

From the checkout root:

```bash
pnpm run build:infra
node scripts/check-starter-layout.mjs
bash scripts/check-starter-helm.sh
bash scripts/check-quality-helm.sh
tofu -chdir=packages/infra/opentofu/aws fmt -check -recursive
tofu -chdir=packages/infra/opentofu/aws init -backend=false -input=false
tofu -chdir=packages/infra/opentofu/aws validate
```

These commands do not create resources. Verify cost, IAM, isolation, trusted TLS and backup/recovery before approving a live deployment. Quality and chaos assets are for isolated non-production targets only.

The previous raw scheduled runner was retired; use only the Helm scheduler. See the [quality deployment runbook](../../docs/quality/operations/DEPLOYMENT.md).
