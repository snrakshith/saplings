# Console-local simulation environment

All fixtures are under the console, not in production provider startup. They reuse SDK, Infra, Remote Config and existing Console contracts. No live credentials or external network endpoints are required; the TLS fixture uses the local OpenSSL executable to generate a temporary certificate. the HTTP harness binds only an ephemeral loopback port. Do not import these modules into production startup or deploy the fixture harness.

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
| external-acceptance.json | Machine-readable coverage/gaps for all 21 live acceptance tasks |
| fixtures.test.mjs / harness.test.mjs | Positive, negative and recovery assertions |

Each call to a factory creates isolated state. Fixture identities and target names are synthetic. Payment capture is explicitly seeded and then reconciled via the existing SDK helper; a created order is not treated as paid. Notification receipts do not claim an external send. The signed sample uses an ephemeral key and is not trusted build provenance. In-memory storage is not a distributed database or proof of real S3 behavior. Fixture data is not persisted across harness runs. Live certification must remain separate.

## External acceptance mapping

Status means fixture code availability, not passed tests: implemented = a focused simulation exists; partial = reusable fixture exists but the corresponding workflow is not fully wired; planned = no dedicated fixture yet. Live rows in the canonical checklist stay externally blocked until real evidence exists.

| Task ID | Fixture | Status | Remaining engineering/live boundary |
| --- | --- | --- | --- |
| IDP-01-050 | Local console harness, source and deployment fixtures | partial | Continuous wizard/deploy/connect integration still needed |
| IDP-02-049 | GitHub exact run/commit/artifact metadata transport | implemented | Live repository and artifact bytes/provenance not verified |
| IDP-03-051 | Existing SDK logical tenant runtime and local harness | implemented | Physical identity/gateway/database provisioning not implemented by fixture |
| IDP-03-052 | Logical suspension and revocable authentication fixtures | partial | Must wire tenant suspension to every actual protected runtime service |
| IDP-04-051 | Existing PKCE/introspection tests; fixture token issue/revoke | partial | Full OIDC ID-token/JWKS/refresh/logout integration remains |
| IDP-05-053 | Ephemeral loopback HTTPS console, certificate trust and authorization tests | partial | Production ingress, secure cookie/CSRF and trusted proxy conformance remain |
| IDP-05-054 | Existing two-connection encrypted SQLite session test | partial | Production-shaped DB failover simulation still needed |
| IDP-05-055 | Real local SQLite backup, integrity check and restored session/project fixture | implemented | External encrypted backup destination and independent recovery remain |
| IDP-07-050 | Canonical SDK analytics event seed and funnel assertions | implemented | Generated app ingestion and dashboard path remain |
| IDP-08-049 | Canonical Remote Config draft/submit/approve/read fixture | implemented | Generated-client rollout schedule and kill switch remain |
| IDP-09-049 | Canonical mock deployment provider and ambiguity/drift test | implemented | AWS inventory adapter and staging deploy remain |
| IDP-09-050 | Injected Infisical CR observations and rotation-generation fixture | partial | Real rotation command and reconciliation logic remain |
| IDP-09-051 | SDK TelemetryAdapter receipt fixture | partial | Scoped logs/traces/metrics query contracts remain |
| IDP-10-053 | Ed25519 signed and tampered sample generator | partial | Production provenance verifier and trust policy remain |
| IDP-10-054 | Existing local concurrency benchmark and DevSecOps gates | partial | Repeatable staging-shaped load/security fixture expansion remains |
| IDP-11-049 | SDK fault plan and provider contract fixtures | partial | Individual adapter-specific protocol fixtures remain |
| IDP-12-024 | SDK PaymentAdapter capture/recovery fixture | implemented | Live payment/webhook/settlement qualification remains |
| IDP-12-036 | SDK NotificationAdapter delivery receipts/fault injection | implemented | Durable delivery retry and provider receipts remain |
| IDP-12-046 | Canonical webhook signature and tamper fixture | partial | External receiver simulation and durable replay lifecycle remain |
| IDP-12-083 | SDK StorageAdapter version/read/page/delete fixture | partial | S3 protocol, quota and independently approved deletion remain |
| IDP-12-109 | Separate customer principal fixture and actual support API | partial | Customer membership, billing and integration runtime paths remain |

## Extending the simulator

Select a stable task ID, reuse the owning package interface, add a positive and negative scenario and inject failure before and after a side effect where applicable. Assert state, audit, isolation and idempotency, not just HTTP 200. Use test-local keys, mock transports and bounded records. Add the new coverage to the manifest and append the tracker history only after evidence is available. For ingress/proxy behavior and production-shaped database failover, extend the local harnesses rather than returning invented success flags.
