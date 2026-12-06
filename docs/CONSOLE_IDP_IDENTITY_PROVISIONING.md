# Managed identity and configuration provisioning / compensation

PR #99, GAP-05 (IDP-03-021). This is an opt-in Console orchestration and trusted provider adapter, not a replacement for Kingsman or Harbor, and not proof of actual external identity/configuration compensation.

## Configuration and boundary

Set SAPLINGS_CONSOLE_IDENTITY_PROVISIONING to a JSON array of at most 100 exact target bindings, for example:

```json
[{"target":{"projectId":"portal","tenantId":"tenant-a","environment":"test"},"endpoint":"https://identity-broker.example.invalid/provisioning","credentialEnv":"SAPLINGS_IDENTITY_PORTAL_TEST_TOKEN"}]
```

Provide the named secret (32–4096 non-whitespace characters) through the host secret mechanism. Do not set the legacy live or mock tenant runtime at the same time. The new path uses a separate durable SQLiteStore file with suffix .identity-provisioning.sqlite; include it in a coordinated backup/restore plan before use. No public ingress or HA certification. A case pins the target, endpoint, credential variable identity, approved platform digest/revision and initiating actor. Tokens may rotate without changing endpoint/variable identity; never redirect a pending case to another provider. The case is intentionally single per scope; no automatic reset, new workflow for a different actor, or manual state edits.

## Provider contract

The Console adapter uses HTTPS POST with host-selected bearer credential, no redirects, bounded request/response and a five-second SDK operation deadline. Each request includes schema saplings-identity-provisioning-v1, unique requestId, exact target, actor, kind, operationId, action (submit/inspect), and either input for submit or reference when available for inspect. Response must echo schema, requestId, target, kind, operationId, action exactly and include result with state (accepted/running/succeeded/failed/unknown) and bounded opaque reference. Operation IDs are durable and deterministic; never return secrets or raw provider objects.

| Operation | Input | Broker obligations |
|---|---|---|
| identity-create | name, configDigest, configRevision | Resolve the exact immutable reviewed config; create only operation-owned identity resources, persist resource ownership and operation outcome |
| configuration-create | name, configDigest, configRevision | Apply exact reviewed configuration, record partial effects and ownership, enforce identity dependency |
| configuration-undo | configDigest, configRevision, originalOperationId | Undo only changes attributable to original configuration operation, reject drift, shared resources and holds |
| identity-undo | configDigest, configRevision, originalOperationId | Undo only original operation-owned identity effects after configuration undo; reject active dependencies, unrelated users/realms and protected resources |

Broker must enforce tenant/project/environment and actor authorization independently, idempotency and ownership with durable evidence, and terminality: failed means no further in-flight effects, including recorded partial changes. Unknown never implies failed. Inverse operations must check original operation identity, current resource revision, native holds and dependency fences, not delete arbitrary named resources. A real broker implementation and provider-side acceptance are still required. The Console sends only name and approved digest/revision, not config documents or credentials; the broker needs a separately configured immutable artifact resolver.

## Operator workflow

Use authenticated GET/POST /api/projects/:projectId/tenants/:tenantId/environments/:environment/identity-provisioning. Admin or scoped operator only; emergency grants denied, enterprise POST requires recent verified browser MFA. GET returns configured flag and bounded case/workflow status. For POST use JSON and existing CSRF/session controls.

1. Start with {"action":"start","digest":"<current approved platform SHA256>"}. This claims a durable case, not a live resource mutation.
2. Advance one step per {"action":"advance"}; current platform approval must match. Resume with the same actor and approved digest if claim was persisted before workflow attachment.
3. On timeout or stale draft, use {"action":"reconcile"}; it only inspects an existing durable provider operation (including its deterministic ID if workflow attachment was interrupted). No new dispatch. Do not treat a missing operation as permission to bypass stale configuration checks.
4. Once a forward step is terminal failed, the owner may request {"action":"request-compensation","reason":"bounded reason"}. A distinct authorized operator approves {"action":"approve-compensation","id":"request id"}. Approval expires in 15 minutes.
5. Owner explicitly advances reverse recovery with {"action":"compensate","confirm":"tenant-a"}. Failed step is included for partial effects, then previously successful steps in reverse order. Unknown inverse evidence is reconciled, not redispatched. Expired approval requires a new independent review. Terminal failed inverse needs manual intervention; never clear the case.
6. Read status; successful reverse workflow is evidence of the broker-reported result, not proof of live resource deletion. A stale configuration with no pending operation and earlier completed steps currently requires manual recovery; there is no unsafe auto-cancel. Successful forward workflow is not tenant activation or readiness certification.

## Acceptance

- Fixture regressions in tests/console-identity-provisioning.test.mjs: stable operation IDs, reverse order, independent review, scope mismatch and expiry, recovery-only no-dispatch, broker rebinding and role restrictions.
- Required follow-up: actual broker create/inspect/inverse implementation, immutable config resolver, provider ownership verification, live HTTP/UI workflow, multi-worker and restart/fault testing, case handoff and coordinated backup/restore. No automatic activation, deletion, or production provider is enabled by default.
- Existing OIDC/JWKS/refresh/MFA acceptance, service account and emergency access tests remain pending exact-head execution. Global logout is Console-local, provider refresh family replay semantics need real IdP acceptance.


## PR #100 approved artifact resolver

PR #100 e52c7aa: approved config snapshot is durably bound to exact target, revision, digest and independent reviewer; host-only owner-scoped resolver with integrity checks, not exposed in status. Snapshot regression added, not executed. Concrete provider-side create/inspect/inverse drivers, original-operation ownership and actual partial-effect recovery remain Partial.

The API start path now captures the exact approved draft and independent reviewer in the same durable case claim; direct legacy case calls without an artifact cannot resolve one. `resolveArtifact` is host-only, checks owner, binding, digest and revision and returns a fresh parsed snapshot. The external broker protocol is unchanged; do not advertise provider-side resolution or compensation until that broker has implemented and verified the ownership/inverse contract. Include the separate identity database in protected backups; no snapshot contents in status/logs.


## PR #100 native durable configuration provider

PR #100 edf9e16, 5f63d0f, aeca876: opt-in native durable Kingsman/Harbor configuration-resource provider, exact approved artifact and ownership, atomic effect/receipt transaction, reverse recovery and consumption pin; host-only materialization command. Four isolated exact-source Node 22 real SQLite cases passed using a minimal transactional storage harness and configuration-validator stub. Full workflow/validators/export and external IdP/gateway process acceptance pending. Verification pending for bounded native configuration provider, not external account provisioning.

Select an explicit native binding in `SAPLINGS_CONSOLE_IDENTITY_PROVISIONING`, e.g. `[{"target":{"projectId":"portal","tenantId":"tenant-a","environment":"development"},"provider":"native"}]`. Existing independent platform approval and compensation review apply. Identity and configuration documents are durable operation-owned resources in the dedicated identity SQLiteStore. Receipts commit atomically; failed zero-effect create reverses as a no-op, pre-existing resources and pinned pairs are protected. No external IdP user/client mutations or automatic runtime activation. For a successful workflow only, a trusted host may run `node console/ops/native-identity-export.mjs PROJECT TENANT ENVIRONMENT ACTOR APPROVED_SHA256 REVISION NEW_PRIVATE_DIRECTORY` after build with explicit existing DB and binding configuration. This pins both resources before writing private JSON documents and a final manifest. Verify the manifest and file hashes before using Starter's existing config file inputs; an incomplete directory must never be used. No automatic unpin or compensation after consumption. The operator must separately verify real realm/gateway startup and scope. Native regression file `tests/console-native-identity-provider.test.mjs` and full workflow acceptance unexecuted.
