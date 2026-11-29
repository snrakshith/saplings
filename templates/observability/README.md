# Local observability template

A reusable local Grafana, Prometheus, Tempo, Loki and OpenTelemetry Collector stack for Saplings templates. This configuration is for local development, not a production deployment.

```sh
export GRAFANA_ADMIN_PASSWORD='replace-with-a-strong-password'
docker compose -f templates/observability/compose.yaml up -d
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

Open Grafana at `http://127.0.0.1:3300`. Configure an OpenTelemetry SDK and start your service using the instructions in `@saplings/observability`. The Saplings Starter API and worker also accept `OTEL_EXPORTER_OTLP_ENDPOINT`. When the service is running in another Compose network, use a reachable service hostname and network instead of `127.0.0.1`.

Use the HTTP integration's stable route-template attributes and inspect the metric names actually exported by your OpenTelemetry provider before adding a dashboard or Prometheus rules. Configure application-specific SLOs and alert destinations based on observed traffic. This template does not provide production authentication, retention, backups, TLS, or alert delivery.

To stop without deleting telemetry data: `docker compose -f templates/observability/compose.yaml down`. Removing the volume deletes stored telemetry.
