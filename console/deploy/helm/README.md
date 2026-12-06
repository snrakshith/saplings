# Console operational chart

This chart is **disabled by default**. It is a private single-pod baseline, not a certified shared-hosting deployment. The application still binds to loopback. No Service or Ingress is rendered in private mode. Public ingress fails at render time, and more than one replica fails when enabled. Do not use a shared SQLite PVC for replicas.

Render the private baseline (use real prebuilt image digest and existing secret/PVC):
```sh
helm template console console/deploy/helm --set enabled=true \
  --set image=registry.example.invalid/console@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa \
  --set existingRuntimeSecret=console-runtime --set existingDataClaim=console-data
```

The image must contain Node 22, the built Console and its workspace dependencies, and start the existing Console entry point. The chart does not build or publish this image. Use restricted Pod Security admission and an enforcing CNI; Kubernetes NetworkPolicy rules are additive. Set explicit DNS/identity/audit/telemetry egress rules only after reviewing their selectors and ports; default denies them. Do not grant a blanket egress rule. The database selector is a reserved approved dependency for a future shared backend, not evidence that PostgreSQL is implemented. The current PVC must be encrypted, private, and single-writer. The single-replica PDB prevents voluntary eviction but cannot provide HA; schedule maintenance deliberately. The shared-hosting values file specifies a future two-replica target but is not installable in that mode.

See [readiness](../../batch-20/READINESS.md) and [disaster recovery](../../batch-20/DISASTER_RECOVERY.md).

Private single-writer safety: `availability.minAvailable` must remain 1; `availability.terminationGracePeriodSeconds` must be at least 60, exceeding the runtime's 45-second shutdown deadline. This allows graceful drain but does not establish HA. Public ingress and replica count above one remain blocked.
