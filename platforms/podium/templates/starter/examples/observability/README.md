# Shared local observability example

This is the single local Grafana, Prometheus, Tempo, Loki and OpenTelemetry Collector configuration for both independent applications and the Saplings Starter. The Starter adds only API and worker environment wiring. The npm package `@saplings/observability` owns instrumentation, not deployment infrastructure.

## Run independently

From the repository root, using Docker Compose v2:

```sh
export GRAFANA_ADMIN_PASSWORD="$(openssl rand -hex 32)"
docker compose --project-directory . -p saplings-observability -f platforms/podium/templates/starter/examples/observability/compose.yaml up -d
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
```

Keep the password securely for subsequent commands and restarts. Open Grafana at http://127.0.0.1:3300 and sign in as `admin` with that password. Configure your service's OpenTelemetry SDK using the [package guide](../../../../../packages/observability/README.md). From another container, use a reachable service hostname instead of localhost.

## Use with the Starter

From the repository root:

```sh
pnpm run starter:prepare
pnpm --dir starter stack:up --observability
```

The preparation script writes a random Grafana password to the restricted local `starter/.starter/compose.env` if absent. Sign in using that value. The Starter uses the same Compose definition, dashboard, alerts and data volume, scoped to its own Compose project. Its API and worker export to `http://observability:4318`. Do not run both stacks on the same host ports simultaneously; override `SAPLINGS_OTLP_PORT` or `SAPLINGS_GRAFANA_PORT` (the Starter also accepts `STARTER_GRAFANA_PORT`).

## Metrics, retention and security

The included dashboard and example rule use the Starter HTTP metric contract. Validate metric names and labels against your exporter; review [example SLOs](slos.md) and establish application-specific thresholds. Prometheus evaluates rules but no Alertmanager or paging is configured. Grafana and OTLP ports bind only to loopback. The local collector is not authenticated and is not a production deployment. Production requires private collector access, TLS, authentication, retention, backups and alert delivery.

Stop independently with the same Compose options and `down`, or use `pnpm --dir starter stack:down --observability` for the Starter. Do not add `--volumes` unless you intend to delete stored telemetry (and, for the Starter, other local state). A previously initialized Grafana volume retains its existing admin credential; changing the environment does not reset it.

Migration: the old `templates/observability` files are now here. Existing standalone users can preserve their old volume by using their previous Compose project name rather than `-p saplings-observability`. Run Starter preparation again before enabling the overlay in an existing checkout.
