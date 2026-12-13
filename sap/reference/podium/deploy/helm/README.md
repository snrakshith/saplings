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

## Private shared HTTPS (single writer)

The opt-in `values-private-shared.yaml` profile supplies a ClusterIP Service on port 443 and an in-process TLS edge on port 8443. Console itself remains bound to 127.0.0.1:4178. The edge validates the exact HTTPS hostname and mounted certificate, strips incoming forwarding/hop-by-hop headers and derives forwarding metadata from the actual private IPv4 TCP peer. It accepts only explicitly configured canonical RFC1918 CIDRs (or exact loopback for local fixtures); the NetworkPolicy additionally restricts the selected peer namespace and pod labels. Use private DNS pointing to the ClusterIP and a certificate trusted by clients. Set the real allowed peer CIDRs, existing TLS secret, runtime secret, image digest and single-writer PVC. The runtime secret must configure enterprise/browser auth, session encryption and operator token as required by hostingStartup. No Ingress, external IP, NodePort or LoadBalancer is created. Do not expose the Service through an external load balancer. Probes reach the loopback app with the fixed trusted-proxy envelope; readiness also requires the HTTPS listener. Certificate rotation requires a controlled single-pod restart. Public ingress and multi-replica mode remain hard-blocked. Helm/live acceptance is required before use.

### Optional private Gateway API ingress

Use the existing private HTTPS Gateway listener, not a new public Gateway or retired ingress-nginx controller. Enable `privateShared.gateway.enabled` and configure its name, namespace, exact HTTPS listener and a same-namespace CA ConfigMap (key `ca.crt`) matching the Console edge certificate. This renders an HTTPRoute and a v1 BackendTLSPolicy requiring backend certificate validation and re-encryption. The controller must support BackendTLSPolicy, the listener must permit only the reviewed private route namespace, and the NetworkPolicy/peer CIDRs must admit only actual Gateway data-plane pods. The edge ignores client forwarding headers, so when proxied, the actual Gateway peer shares a rate budget; do not bypass that budget. Check Accepted/ResolvedRefs and BackendTLSPolicy status and test wrong-CA failure before enabling access. The chart creates no Gateway or external address; the operator must independently verify the chosen listener is private. Public ingress and HA remain disabled. References: https://gateway-api.sigs.k8s.io/guides/user-guides/tls/ and https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/.
