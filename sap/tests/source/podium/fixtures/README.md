# Console-local simulation environment

All fixtures are under the console, not in production provider startup. They reuse SDK, Infra, Remote Config and existing Console contracts. No live credentials or external network endpoints are required; the TLS fixture uses the local OpenSSL executable to generate a temporary certificate. The HTTP harness binds only an ephemeral loopback port. Do not import these modules into production startup or deploy the fixture harness.

## Run

```sh
pnpm install --frozen-lockfile
pnpm run build:all
pnpm run test:console:fixtures
```

The normal Vitest suite also includes these files; no production gate is waived. The fixture tests are newly submitted and must pass current-head CI before any acceptance claim.

| Module | Purpose |
| --- | --- |
| faults.mjs | One-shot before/after failure injection |
| sdk-providers.mjs | SDK store, versioned storage, payments, notifications, authentication and telemetry |
| platform.mjs | Existing deployment and tenant mocks, injected Infisical/GitHub responses, signed sample |
| domain-data.mjs | Canonical analytics events and Remote Config state |
| harness.mjs | Ephemeral Console HTTP app with explicit isolated operator/customer grants |
| database.mjs | Local SQLite backup, integrity check and reopened snapshot |
| tls.mjs | Local HTTPS console transport, temporary certificate and trust checks |
| identity.mjs | Stateful PKCE and enterprise introspection fixture |
| protocols.mjs | AWS command transport, webhook replay ledger, test attestation verification |
| operations.mjs | Golden path, scoped telemetry, transactional failover and local load scenarios |
| external-acceptance.json | Machine-readable coverage/gaps for all 21 live acceptance tasks |
| fixtures.test.mjs / harness.test.mjs | Positive, negative and recovery assertions |

Each call to a factory creates isolated state. Fixture identities and target names are synthetic. Payment capture is explicitly seeded and then reconciled via the existing SDK helper; a created order is not treated as paid. Notification receipts do not claim an external send. The signed sample uses an ephemeral key and is not trusted build provenance. In-memory storage is not a distributed database or proof of real S3 behavior. Fixture data is not persisted across harness runs. Live certification must remain separate.

## External acceptance mapping

Status means fixture code availability, not passed tests: implemented = a focused simulation exists; partial = reusable fixture exists but the corresponding workflow is not fully wired; planned = no dedicated fixture yet. Live rows in the canonical checklist stay externally blocked until real evidence exists.

| Task ID | Fixture | Status | Remaining engineering/live boundary |
| --- | --- | --- | --- |
| IDP-01-050 | Actual Console generation, archive verification, release publishing, tenant provisioning and mock deployment journey | implemented | Production wizard durability and authenticated runtime connection remain engineering tasks |
| IDP-02-049 | GitHub exact run/commit/artifact metadata transport | implemented | Live repository and artifact bytes/provenance not verified |
| IDP-03-051 | Existing SDK logical tenant runtime and local harness | implemented | Physical identity/gateway/database provisioning not implemented by fixture |
| IDP-03-052 | Logical SDK suspension, canonical metering denial and tenant token revocation | implemented | Enforce suspension on every real protected service; no live ingress qualification |
| IDP-04-051 | Stateful PKCE code exchange and actual enterprise introspection client with replay, expiry and revocation cases | implemented | Full OIDC ID token, JWKS, refresh and provider logout remain engineering tasks |
| IDP-05-053 | Actual loopback HTTPS Console with certificate trust, host denial and forwarded-header negative tests; existing browser origin tests | implemented | Production ingress, secure cookies, CSRF and proxy trust implementation remain |
| IDP-05-054 | Canonical transactional store outage, epoch fencing and rollback fixture; actual SQLite snapshot | implemented | PostgreSQL replica/failover and real multi-writer infrastructure remain; epoch simulation is not replication |
| IDP-05-055 | Real local SQLite backup, integrity check and restored session/project fixture | implemented | External encrypted backup destination and independent recovery remain |
| IDP-07-050 | Canonical SDK analytics event seed and funnel assertions | implemented | Generated app ingestion and dashboard path remain |
| IDP-08-049 | Canonical Remote Config draft/submit/approve/read fixture | implemented | Generated-client rollout schedule and kill switch remain |
| IDP-09-049 | Canonical mock deployment provider and ambiguity/drift test | implemented | AWS inventory adapter and staging deploy remain |
| IDP-09-050 | Infisical controller generation lag, unavailability, reconciliation, scope denial and redacted observations | implemented | Actual rotation command, provider version proof and application reconciliation remain |
| IDP-09-051 | Scoped, bounded synthetic metrics/logs/traces query fixture and SDK telemetry receipt transport | implemented | Canonical production observability query adapters and instrumentation remain |
| IDP-10-053 | Test-key-pinned Ed25519 fixture verifier with exact commit and artifact bytes | implemented | Production attestation format, issuer trust, signature policy and live provenance remain |
| IDP-10-054 | Bounded concurrent local HTTP requests with valid/invalid credentials | implemented | Production-shaped sustained load, security testing and latency thresholds remain |
| IDP-11-049 | Real AWS S3/SES/SNS adapters with injected command transport, identity and fault fixtures | implemented | Additional adapter-specific protocols and live acceptance remain |
| IDP-12-024 | SDK PaymentAdapter capture/recovery fixture | implemented | Live payment/webhook/settlement qualification remains |
| IDP-12-036 | SDK NotificationAdapter delivery receipts/fault injection | implemented | Durable delivery retry and provider receipts remain |
| IDP-12-046 | Canonical webhook signature verification and transactional receipt replay, collision and rollback simulation | implemented | Real external receiver transport and production durable workflow integration remain |
| IDP-12-083 | Real S3 adapter command fixture with versions, scope, pagination, delete failure and recovery | implemented | Storage quota, approved deletion lifecycle and actual provider qualification remain |
| IDP-12-109 | Actual SDK membership/subscription/integration seed and tenant-isolated support HTTP scenario | implemented | Customer-facing membership, billing and integration endpoints remain engineering tasks |

## Extending the simulator

Select a stable task ID, reuse the owning package interface, add a positive and negative scenario and inject failure before and after a side effect where applicable. Assert state, audit, isolation and idempotency, not just HTTP 200. Use test-local keys, mock transports and bounded records. Add the new coverage to the manifest and append the tracker history only after evidence is available. All 21 external dependencies now have focused fixture code; the latest additions require fresh CI. A fixture is intentionally narrower than the production workflow: use the remaining field to identify required engineering. The failover fixture models outage and stale epochs, not PostgreSQL replication. The TLS fixture does not enable remote hosting. The golden path composes existing endpoints, not a durable production orchestrator. Do not close live acceptance rows using fixture results.

## Durable tenant fixture

`createDurableTenantFixture(filename)` uses the existing SQLiteStore adapter and canonical SDK logical tenant lifecycle. Use a dedicated test database path; close and reopen the fixture to check persistence, revision fencing and retry behavior. `createBoundTenantRuntime` accepts only explicit host-provided target bindings and an injected transport; it rejects malformed or cross-scope responses and treats timeouts as unknown outcomes. It reads current status before retrying provisioning. This is not live runtime startup integration or physical tenant provisioning.
