# @saplings/infra

Shared infrastructure capability layer for the developer console, MCP and application templates. The package is cloud-credential-free and side-effect-free: it validates inputs, creates deterministic plans and renders Kubernetes workloads. The canonical OpenTofu, Helm and operational assets remain under the repository's `infra/` directory; application-specific migration and runtime orchestration stay with their owning application.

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

The console offers an interactive workload plan; the Starter exposes `pnpm infra:plan <workload.json>`. The package now includes a host-authorized deployment controller, atomic PostgreSQL state adapter, mock and injected Kubernetes providers, rollback proposals, partial drift inspection and AWS backend configuration. These are reusable SDK primitives; the console remains a read-only planning surface until authenticated server-side control-plane integration is qualified.

## Deployment lifecycle

Use `createDeploymentController(store, provider, authorize)` with a trusted, authenticated actor and an explicit target (project, environment, namespace, workload name). Proposal and approval must be performed by different identities. Execute requires the current approved revision; state is claimed by CAS before a provider write. Failed or ambiguous writes become uncertain and cannot be retried automatically. Reconciliation only observes a matching workload; rollback creates a new proposal for a previously deployed specification. A crashed worker may leave an applying record: fence the worker and investigate manually before changing state. No general-purpose destroy operation is exposed.

`createPostgresDeploymentStore` uses a single row per target and atomic revision comparisons. Apply `deploymentStateMigration` separately with a migration principal. The host must implement tenant-aware authorization, trusted bindings, operation audit logs, credentials, retention, recovery and transport. The memory store and mock provider are for tests only.

`createKubernetesDeploymentProvider` requires an injected server-side runner that executes kubectl without a shell, imposes deadlines and output bounds and rejects nonzero exits. Configure target-to-context bindings from trusted configuration, use least-privilege namespace credentials, and never accept context or command arguments from a client. It performs server dry-run and rollout checks; drift observation compares declared resource fields and deployment readiness, but does not inventory undeclared resources. NetworkPolicy is opt-in via `restrictIngress: true` (same-namespace inbound traffic only; egress unchanged). Existing resources are not pruned when omitted: review policy and disruption-budget removal separately. Do not use the generic renderer for Starter migrations or worker orchestration.

`createAwsStatePlan` renders per-project/environment encrypted S3 state configuration with an existing DynamoDB locking table. The host must bootstrap and qualify the remote backend independently.

See [engineering readiness](../../infra/ENGINEERING_READINESS.md) for remaining release gates.
