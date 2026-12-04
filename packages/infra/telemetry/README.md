# Shared observability deployment

Use `createTelemetryStackPlan` from `@saplings/infra`. It generates chart values for Prometheus Operator, Prometheus, Alertmanager, Grafana, Loki, Tempo and OpenTelemetry Collector. No upstream charts are forked. The development-only LGTM Compose example is not a production cluster deployment.

## Prerequisites

- Dedicated private monitoring namespace and a CNI enforcing NetworkPolicy; select only trusted application namespaces. All telemetry is for one operator trust domain. Do not treat tenant labels as authorization.
- Existing encrypted object storage and distinct workload identities for Loki and Tempo, encrypted persistent volumes and reviewed retention policies.
- Existing Grafana admin Secret containing admin-user and admin-password, and Alertmanager configuration Secret containing alertmanager.yaml with real, reviewed receiver and routing configuration. Never include credentials in the plan.
- Four reviewed upstream chart archives, named metrics.tgz (kube-prometheus-stack), logs.tgz (Loki), traces.tgz (tempo-distributed) and collector.tgz (opentelemetry-collector). Record their SHA256 checksums. Select exact versions, inspect their values and lock the images by digest; the generator is not a chart-version compatibility guarantee.
- Private service endpoints for each release, with no public unauthenticated log, trace or metric ingestion. Use TLS/mTLS or a trusted service mesh where required, including workload authentication. Loki and Tempo tenant headers in the generated collector are not authentication.

## Render and qualify

Generate the plan using the SDK, materialize its files in a new directory, then run the packaged `operations/render-telemetry.sh` with that plan's infra/telemetry directory, reviewed chart archive directory and a new output directory. The script verifies the archive digests, lints and renders. It does not download or install charts. Review generated resources including CRDs, RBAC, all image references and network paths before applying with your approved release process. Some upstream cluster monitoring components require additional permissions and scrape access; qualify these deliberately rather than disable security controls.

Check Prometheus target discovery, Loki OTLP logs, Tempo traces, Grafana datasources, storage retention and the Alertmanager receiver. Send a synthetic test alert and record receipt; simulate collector restart, disk pressure, replica loss and restore. The attributes processor removes selected sensitive attributes only: applications must prevent personal data, tokens and credentials in telemetry bodies and labels. Verify all retention/deletion policies against business requirements.

## Sources for chart contracts

- https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack
- https://grafana.com/docs/loki/latest/setup/install/helm/
- https://grafana.com/docs/tempo/latest/set-up-for-tracing/setup-tempo/deploy/kubernetes/helm-chart/
- https://opentelemetry.io/docs/platforms/kubernetes/helm/collector/
