# @saplings/infra

Shared infrastructure capability layer for the developer console, MCP and application templates. Planning APIs are cloud-credential-free and side-effect-free; deployment providers require a separately authorized host. OpenTofu modules, both Helm charts, Docker, Kubernetes and operational assets are owned by this package. Application-specific migration code and runtime configuration remain with their owning application.

```ts
import { createWorkloadPlan } from '@saplings/infra';

const plan = createWorkloadPlan({
  name: 'my-api',
  namespace: 'my-app',
  environment: 'staging',
  image: 'registry.example.invalid/my-api@sha256:' + '0'.repeat(64),
  port: 3000,
  healthPath: '/health',
  existingSecret: 'my-api-runtime',
});
```

Replace the illustrative digest with a real immutable image. Write the returned file to an explicitly chosen directory only after review. The renderer supplies a private Service, non-root workload, resource bounds, readiness check and a disruption budget for multiple replicas. It never creates a namespace, credentials, or cloud resources. Production requires at least two replicas. Images must support the security context and the non-privileged port; no runtime compatibility is implied.

`listInfrastructureCapabilities()` and `createReferencePlan(id, source)` provide a shared contract for canonical reference assets; the source is injected by the host so scoped MCP catalogs cannot be bypassed. Commands are informational only.

The console offers an interactive workload plan; the Starter exposes `pnpm infra:plan <workload.json>`. The package now includes a host-authorized deployment controller, atomic PostgreSQL state adapter, mock and injected Kubernetes providers, rollback proposals, partial drift inspection and AWS backend configuration. These are reusable SDK primitives; the console also offers an opt-in, host-bound Kubernetes lifecycle with persistent local state.

## Deployment lifecycle

Use `createDeploymentController(store, provider, authorize)` with a trusted, authenticated actor and an explicit target (project, environment, namespace, workload name). Proposal and approval must be performed by different identities. Execute requires the current approved revision; state is claimed by CAS before a provider write. Failed or ambiguous writes become uncertain and cannot be retried automatically. Reconciliation only observes a matching workload; rollback creates a new proposal for a previously deployed specification. A crashed worker may leave an applying record: fence the worker and investigate manually before changing state. No general-purpose destroy operation is exposed.

`createPostgresDeploymentStore` uses a single row per target and atomic revision comparisons. Apply `deploymentStateMigration` separately with a migration principal. The host must implement tenant-aware authorization, trusted bindings, operation audit logs, credentials, retention, recovery and transport. The memory store and mock provider are for tests only.

`createKubernetesDeploymentProvider` requires a server-side runner. The Node-only `createKubectlRunner` from `@saplings/infra/node` executes a trusted absolute kubectl path without a shell, with a fixed kubeconfig, deadlines and output bounds. Configure target-to-context bindings from trusted configuration, use least-privilege namespace credentials, and never accept context or command arguments from a client. It performs server dry-run and rollout checks; drift observation compares declared resource fields and deployment readiness, but does not inventory undeclared resources. NetworkPolicy is opt-in via `restrictIngress: true` (same-namespace inbound traffic only; egress unchanged). Existing resources are not pruned when omitted: review policy and disruption-budget removal separately. Do not use the generic renderer for Starter migrations or worker orchestration.

`createAwsStatePlan` renders per-project/environment encrypted S3 state configuration with an existing DynamoDB locking table. The package includes a separate encrypted, versioned state-bootstrap root. The host must provision and qualify the backend independently.

See [engineering readiness](./ENGINEERING_READINESS.md) for remaining release gates.

## Bundled infrastructure assets

Node.js consumers can use the explicit release asset API, without a Saplings checkout:

```ts
import { loadBundledAssets, listBundledAssets } from '@saplings/infra/assets';

const groups = listBundledAssets();
const chart = loadBundledAssets('application-helm');
```

Assets are returned as path/content pairs for a reviewed destination. The API does not write files or execute commands. The package build snapshots only explicitly listed files, never Terraform state, secret inputs or working directories. The browser-safe main entry point does not import Node filesystem code. MCP uses its authorized snapshot and never bypasses it to read the installed package's assets.

See [asset ownership](./ASSETS.md) for the repository layout and validation commands.

## AWS composition

Use the `aws` asset bundle for the greenfield network, EKS, data, flow-logs and WAF modules. Use `aws-state-bootstrap` separately to prepare a reviewed S3/KMS/DynamoDB backend. Module resource addresses differ from the old flat baseline; never point the new root at an existing state file. The package does not apply infrastructure automatically.

## Environment and operational planning

`environmentProfile` returns recommended replica counts, resource targets and ingress isolation by environment. `createIngressPlan` renders an explicit TLS ingress for an existing controller, and rejects workloads with an unresolved ingress policy. `createInfisicalPlan` is the preferred native Kubernetes secret-sync path; `createExternalSecretPlan` remains an optional alternative for externally managed installations, never for the same target. `estimateMonthlyCost` computes estimates from caller-supplied monthly quantities and unit rates; it never claims a current AWS quote. Optional EC2 and S3 modules can be composed independently or enabled in the AWS baseline.

The deployment controller supports cancellation of unapplied intent and recovery of stranded applying records only after a trusted host fencing callback confirms the prior worker cannot write. PostgreSQL CAS now atomically appends each revision to a history table; restrict update/delete rights on that table and define retention. The fencing callback is a contract, not a distributed worker implementation.

## Developer console integration

The local console exposes scoped infrastructure routes and a deployment lifecycle panel. Configure `SAPLINGS_CONSOLE_INFRASTRUCTURE` on the trusted server as JSON with absolute `binary` and `kubeconfig` paths and a `bindings` array containing `{ target: { project, environment, namespace, name }, context, version? }`. Without this setting the execution API is disabled. Editors propose or cancel, operators approve/execute/reconcile, and approval must be independent of the requester. SQLite persists local state and history; the PostgreSQL adapter is the multi-host building block. The Kubernetes provider records the context, binding version (default `1`) and live target namespace UID with each proposal. Grant the runner `get` on the specific Namespace object by name. Keep kubeconfig and its credentials under host control and restart the host to change bindings. A changed identity or a legacy approval requires the requester to cancel and submit a fresh proposal. Previously deployed legacy records can start a new proposal. Use a separate state scope when moving a workload between clusters.

On a single Linux host the console takes an exclusive util-linux `/usr/bin/flock` beside its local SQLite database. Every kubectl child inherits the lock descriptor. Keep the database and its `.writer.lock` file on the same local filesystem and preserve the lock file while operating. After restart, inspect the target as an operator and select **recover-interrupted**, then **reconcile** or **recover-previous**. Recovery records the actor and revision. A partial rollout remains uncertain for manual inspection. Records created on other platforms or before writer locking require external fencing. Qualify live recovery in staging before production.

## Operational capabilities

`createMonitoringPlan` emits a ServiceMonitor and availability alert for an existing Prometheus Operator. `createPipelinePlan('npm' | 'pnpm')` generates a least-privilege CI and SCA baseline; MCP uses the same implementation. The AWS identity module grants an EKS service account narrowly scoped access to existing Secrets Manager and KMS resources for AWS-specific integrations. These are composable capabilities, not a replacement for live alert routing, full DevSecOps pipelines, secret rotation or staging acceptance.

## Shared observability and security automation

Use `createTelemetryStackPlan` to generate four upstream Helm values files, an archive checksum lock and private namespace policies for Grafana, Prometheus, Alertmanager, Loki, Tempo and OpenTelemetry Collector. The console exposes the same planner. Use the bundled `telemetry` group for the rendering script and qualification guide. Reviewed upstream archives, encrypted object storage, workload identities, existing secrets, private services and live acceptance are required. No chart or cloud resource is installed by the planner.

Use `createBundledDevSecOpsPlan('source' | 'container')` from `@saplings/infra/assets` to generate a complete standalone workflow and its canonical evidence checker. The source profile uses CodeQL, Trivy dependency and IaC scanning, and Gitleaks. The container profile adds image scanning, CycloneDX SBOM and an OWASP ZAP passive baseline against a disposable loopback application. All actions are commit-pinned, findings fail the gate, and no deployment or production scan is enabled. Configure a reviewed ZAP image digest before enabling the container profile. The repository's existing Starter release pipeline retains its stronger application-specific gates and now shares the same report checker.

## Infisical and operational recovery

Use `createInfisicalPlan` for the native operator v2 resources. See [Infisical setup and rotation](./secrets/README.md). Workloads use an existing synced Secret and opt in to reload with `infisicalReload: true`; the durable application chart supports `infisicalAutoReload: true`. No controller is installed by the planner. Infisical identity and upstream credential rotation require platform bootstrap and live qualification.

`createManagedIngressPlan` composes cert-manager Certificate, ExternalDNS hostname annotation and a narrowly selected ingress-controller NetworkPolicy. It requires existing controllers and a reviewed ClusterIssuer. `createBackupSchedulePlan` produces a suspended, non-root PostgreSQL backup CronJob for a reviewed image, TLS credentials and encrypted PVC; restore testing and off-cluster retention remain explicit operations. `inspectDeploymentInventory` performs a bounded read-only sweep; `proposeRemediation` creates a fresh proposal after detecting drift, and `recoverPrevious` observes the last deployed workload without issuing writes. The console provides remediation and previous-state recovery actions. The Node-only drift monitor now supports bounded, non-overlapping scheduled observations, and the local console persists the latest observation per trusted target. Real distributed worker fencing remains a host responsibility.

Starter and generated applications use `pnpm infra:plan <input.json> [workload|infisical|telemetry|backup|ingress]`, backed by the single package dispatcher. Inputs contain references, not credential values. Plans must be independently reviewed and materialized before use.

Set an optional integer `driftIntervalMs` (60000–86400000) in trusted `SAPLINGS_CONSOLE_INFRASTRUCTURE` host configuration to enable the read-only scheduler. It cannot apply changes; remediation still requires independent approval. Local SQLite stores the latest observation per configured target. For multi-host operation, qualify a shared durable store and leader scheduling. The optional AWS account budget module creates actual/forecast billing notifications, not a spending cap. Live AWS pricing and multi-cloud providers remain separate work.

## Practical deployment checklist

Start with the immutable workload specification and a dedicated namespace. Use environmentProfile for sizing recommendations; generic rendering does not automatically apply all profile recommendations. Generate separate Infisical, ingress, telemetry and backup plans and review their prerequisites. For durable Starter API, web, worker and setup jobs, use the bundled application Helm chart instead of the generic workload renderer. Provision AWS state separately, validate the reviewed OpenTofu configuration, and inspect the actual plan before applying. Only trusted server-side providers receive cluster credentials. Observe rollout, alert delivery and credential rotation in staging before promoting to production. Treat an ambiguous write as uncertain, and perform independent approval for remediation or rollback. Verify off-cluster backup retention and restore drills rather than assuming a backup CronJob guarantees disaster recovery.

The documentation site contains a dedicated visual infrastructure architecture guide with capability, lifecycle, AWS, secret synchronization, observability, environment, DevSecOps and recovery diagrams. These illustrate existing implementations and explicit external prerequisites rather than claim live readiness.

## Infisical status observations

`createInfisicalStatusReader` binds a workload to a trusted context and synchronization controller name. It reads only the named Infisical controller resource and returns bounded, redacted conditions and generation evidence. It never reads Secret objects or asserts credential rotation. Use a read-only cluster identity and verify rotation separately.
