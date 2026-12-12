# Delivery host runbook

This is a greenfield opt-in deployment; do not run the historical standalone Flow and Altair APIs as the Podium control plane. The new processes share canonical scoped journals and require reviewed host configuration. They are not started by the Podium API.

## Process entry points

| Process | Command | Trusted operator module |
| --- | --- | --- |
| Control plane | pnpm --filter @saplings/console start | Existing Podium configuration |
| Delivery worker | pnpm --filter @saplings/console start:delivery-worker | SAPLINGS_DELIVERY_WORKER_MODULE; exports createDeliveryWorker |
| Static origin | pnpm --filter @saplings/console start:website-origin | SAPLINGS_WEBSITE_ORIGIN_MODULE; exports createOriginConfiguration |
| GitHub webhook | pnpm --filter @saplings/console start:github-webhook | SAPLINGS_GITHUB_WEBHOOK_MODULE; exports createWebhookConfiguration |

Build first using the frozen workspace install and normal build commands. All module paths are absolute and trusted administrator code, not browser parameters. Use isolated OS identities and credentials per process. Runtime worker configuration must explicitly select the same canonical database as the control plane. Full PostgreSQL control-plane cutover remains incomplete.

## S3-backed origin example

Use the checked-in `tools/delivery/s3-origin.example.mjs` with a built checkout, a read-only SQLite handle to the canonical Podium database, a dedicated S3 role with GetObject limited to the required artifact prefixes, and a reviewed bucket. The worker is separately responsible for writing artifacts. Configure:

- SAPLINGS_WEBSITE_ORIGIN_MODULE: absolute path to the example module
- SAPLINGS_DELIVERY_SQLITE_FILE: absolute canonical database path
- AWS_REGION and SAPLINGS_DELIVERY_ARTIFACT_BUCKET: host-selected AWS region and private bucket
- SAPLINGS_DELIVERY_ORIGIN_BINDINGS: JSON array of {host,scope:{projectId,tenantId,environment}} records
- SAPLINGS_WEBSITE_ORIGIN_PORT: loopback port, default 4180

The origin binds loopback only. Use a separate registrable customer-content domain, no control-plane cookies, a trusted TLS proxy with exact Host forwarding, independent origin/tenant authorization and ingress rate limits. Do not expose the loopback origin directly. CDN must not cache mutable selection responses; CloudFront, Route 53 and ACM automation are still pending. Host binding must be explicitly authorized and domain ownership reviewed.

Prepare a release with the website worker, verify the stored manifest, and select the release with an independent operator using the current target revision. The origin reads the latest selection for every request. Roll back by selecting an older verified non-preview release. No destructive artifact deletion is performed. Existing responses in flight may finish with the prior release; subsequent requests use the new selection.

## Worker and webhook configuration

Provide a host module returning the documented DeliveryWorkerConfiguration, with explicit scope/domain provider bindings, canonical repository, storage, authorization, provider-specific exclusive dispatch guard, and close function. Use runtimeDriverRouter for multiple configured kinds. No default cloud write permissions are granted.

For GitHub webhook configuration return bindings (id, secret, source), an async current authorization function, and canonical WebsiteStore.request or PostgreSQL equivalent. Configure the GitHub App push event to the reviewed ingress path /github/<binding-id>. Request bodies are bounded, signature checked and replay-safe; approval remains independent. Bind loopback port 4181 by default. Proxy must preserve raw request bytes. Apply ingress rate limits and credential rotation outside the listener.

The offline framework runner requires a reviewed digest-pinned rootless Podman image, immutable checkout, package-lock.json and preloaded /opt/npm-cache; it disables install scripts and network. Use dedicated VM/runner identity, quota-limited scratch volumes, image scanning and no credentials in source or build images. It does not provision the offline cache or claim a qualified sandbox.

## Qualification and pending work

Run the manual CI podium_delivery job and the dedicated disposable PostgreSQL contracts. Then exercise the actual S3 origin, GitHub App, Podman image, EKS and CloudNativePG on disposable resources; record exact commit, environment, results and cleanup. Verify denied cross-tenant access and stale revisions.

Development implemented is not equivalent to build/test passed or production qualified. The following still require code: coordinated legacy runtime/auth/SDK consolidation, live cloud routing/TLS/CDN automation, preview lifecycle cleanup, registry/container build/signing and ECS, mobile store/OTA, remaining database engines and backup/recovery, durable notifications, browser acceptance and production security gates. External credentials alone will not close these items.

## Preview and AWS host additions

Use preview origin binding {host,scope,preview,previewSuffix}, with host generated by previewHostname over JSON.stringify([projectId,tenantId,environment]). Only nonproduction bindings are accepted. Select a prepared release with the preview's current revision; retirement is terminal, idempotent, removes serving selection and fences outstanding jobs, without deleting retained artifacts. GitHub close/reopen event automation and wildcard DNS/TLS remain incomplete.

The AWS website provider accepts dedicated prebound CloudFront distributions and public hosted zones, a trusted absolute AWS CLI binary, current authorization/ownership and durable dispatch guard. It checks account and exact HTTPS configuration, can request ACM DNS certificates and create an alias only where no conflicting record exists, and submits idempotent CDN invalidation. It does not create distributions or automatically manage ACM validation DNS. The native PostgreSQL probe requires scoped CA and password resolution, network access to the bound CNPG RW service, and explicit monitoring grants. Never place credentials in the browser or repository.

## Framework checkout and preview retirement

Configure a GitHub source binding with framework static, vite or astro, exact repository/installation and root/output. createGithubWebsiteRunner composes the existing read-only GitHub App source adapter with the offline framework executor. Supports bounded regular files, an npm package-lock.json, a dedicated prewarmed cache and a pinned Podman image; not a general monorepo package manager or arbitrary shell service. Public environment variables must have VITE_PUBLIC_ or PUBLIC_ prefixes respectively; they may be visible to site visitors. Never pass secrets into static builds. Optional webhook configuration retire(scope,preview,repository) must call the corresponding canonical repository retirement method; subscribe to pull_request events to retire merged PRs. Closed-unmerged events do not retire permanently. Build stage records are available in the release timeline, but raw stdout/stderr are not retained.
