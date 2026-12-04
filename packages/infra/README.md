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

The console offers an interactive workload plan; the Starter exposes `pnpm infra:plan <workload.json>`. This is the initial reusable capability, not a complete deployment control plane. Provider modules, state, execution, approval, rollback, network policy, and real deployment qualification remain separate work.
