# Runtime operations: batches 6–10

## Implementation

- Batch 6: immutable image digest, backend runtime/target/health/resource intent, EKS preview reusing @saplings/infra; no ECS/EKS deployment, registry push, image signing or traffic switch.
- Batch 7: immutable source SHA, Expo/bare and Android/Linux or iOS/macOS selection, signing reference, OTA runtime and rollout intent. No signing, compilation, artifact discovery, store or OTA publication.
- Batch 8: PostgreSQL, MongoDB, Valkey and Kafka offering/configuration validation. Existing preserved Altair operator code remains separate. No Valkey operator is selected. No real credentials, database readiness or native connection.
- Batch 9: backup policy, optional schedule, encryption reference, restore target and optional PITR intent, resize/rotation/deletion with retention. Lifecycle operations require a successful scoped database operation; restore additionally requires successful matching backup operation. No provider-backed backup, restore, PITR or destructive action is enabled.
- Batch 10: durable SQLite operation journal in Podium's active DB, scope/domain idempotency, max 50 active requests, independent approval, revision checks, cancellation before dispatch, append-only transition history by application convention, worker lease and heartbeat. Expired or ambiguous writes move to unknown, never auto-retry. Cron validation and suspended, non-root CronJob render-only preview. No scheduler/worker starts automatically. No cost metering or real logs yet.

## Security and qualification

Routes reuse Podium authentication, native application permission checks, project/environment scope and MFA; machine/emergency principals denied. No raw provider errors or secret values are intended to be stored. Secret references are never resolved by this code. UI presents requests, not running infrastructure. A host-qualified adapter must independently authorize each dispatch, enforce provider fencing and verify observed results. Unknown operations require reconciliation before redispatch. The generic worker is a primitive, not a concrete isolated execution process; cooperative timeout does not kill an uncooperative provider.

SQLite is the active runtime. PostgreSQL parity, full service integration, provider-specific security/quotas, lifecycle state reconciliation and provider tests remain outstanding. Existing mobile and Altair sources are not modified. Existing CI triggers are unchanged.

## Verification

After workspace dependency build, run `pnpm --filter @saplings/console build` and `pnpm --filter @saplings/console test:runtime-delivery`. Tests cover plan validation, scope, idempotency, independent approval, cancellation, expiry, simulated driver observation and role rules. No tests executed in the connector environment.

### Preview and journal hardening

Fargate previews validate supported CPU/memory pairs and explicitly list host binding prerequisites. CloudNativePG has a render-only manifest; other engines show desired settings and unresolved operator/cluster requirements. Operation history is visible in the UI. Duplicate active/uncertain resource requests are rejected; lifecycle requests serialize per resource and prevent storage shrink or operations after confirmed deletion. This is local journal protection, not a provider resource lock. No provider execution was enabled.
