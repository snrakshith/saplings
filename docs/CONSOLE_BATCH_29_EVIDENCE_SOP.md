# Batch 29 — evidence recalculation and adapter governance

## Evidence SOP (IDP-10-052)

1. Select the authorized project and environment. For a release use the verified repository head, rather than manually substituting another commit. For advisory commit reports enter the exact 40-character commit.
2. Load the active independently approved policy. Optional rule control identifiers map controls to evidence; exceptions require a ticket and expiry. Expired exceptions fail the policy. An unexpired exception does not certify a failed observation.
3. Obtain signed evidence from a trusted host producer. The Ed25519 statement binds project, environment, commit, source, context, times and the SHA-256 artifact digest. Submit via the existing ingestion route. Never upload signing private keys.
4. For measurement schema `saplings-scorecard-measurements-v1`, supply kind and data. Tests: passed/failed/skipped nonnegative counts; pass rate excludes skipped, zero executed is unknown. Accessibility: automatedPassed, automatedFailed, manualPassed, manualFailed and manualEvidenceDigest (64 hex or null). A manual digest is a producer assertion, not independent verification of the underlying review. Dependencies: entries with name, installed and latest (null when unknown); unknown latest versions keep the score unknown. Outage: metrics array; the signed outage supersedes the older observation, never becomes a passing value.
5. Re-evaluate on policy approval, evidence submission, key revocation, exception expiry or candidate change. Freshness and trust are checked at read time. Date-filtered trends are historical only. Export the advisory report and checklist with scope and evidence digests.
6. For artifact inventory failures retry the same run and commit. Reject a changed attempt during retry; explicitly load a new run if required. Preserve job conclusions and mark unavailable evidence unknown. Use the runner-side recovery utility below for actual uploads.
7. Verify current release identity, authoritative head, all required gates, exact attempt and artifacts independently before releasing. Reported signed gate evidence is not independent release certification.

## Current release dashboard and canonical acceptance gates (IDP-10-044, IDP-10-049)

Configure host-only `SAPLINGS_CONSOLE_RELEASE_HEAD_BINDINGS` as JSON array entries containing project, release (UUID), revision, digest (64 hex), repositoryId (decimal string), repository (owner/name), ref (refs/heads/... or refs/tags/... resolving directly to a commit). Configure `SAPLINGS_CONSOLE_RELEASE_GITHUB_TOKEN` securely on the host with read access to the repository. Do not expose it to browser clients. Missing bindings or inaccessible/mismatched repositories fail closed. Update a binding only after reviewing the new release revision and digest.

The Console resolves the exact configured repository ID and ref, confirms the returned commit, and checks that the release record has not changed during lookup. The user can select project, environment, release and UTC dates; a scoped operator without shared inventory access can enter the known release UUID. Date filtering is advisory; the required-gate checklist always evaluates fresh exact-head evidence, not historical date selections.

The release-gate list is shared with the release policy generator at `scripts/release/required-gates.json` (45 gates at implementation). To submit reported gate outcomes, approve a `release.gates` rule for the trusted source and context. Use measurement kind `release-gates` with data fields release, revision, digest, repositoryId, ref and gates (entries with id, status passed/failed/unknown, evidenceDigest 64 hex or null for unknown). Sign the envelope for the exact current commit. Missing gates are unknown, failed gates remain failed, and expired/mismatched evidence is excluded. A reported-complete result still requires independent gate and artifact verification.

## Runner-side artifact recovery (IDP-10-050)

The reusable `scripts/recover-console-artifact-upload.mjs` utility stages only the fixed evidence paths, hashes them, and uploads a recovery manifest and available files under a run/attempt/commit-specific name. It uses the supported GitHub Actions artifact client (`@actions/artifact`, provisioned in the trusted runner environment). With the original gate exit code in `SAPLINGS_GATE_EXIT_CODE` and standard GitHub run environment variables, invoke `node scripts/recover-console-artifact-upload.mjs` from the exact runner checkout. This is a host-invoked recovery entry point; workflow invocation and artifact-client installation are not modified in this batch. It retries transient failures at most three attempts after inventory reconciliation, never overwrites existing artifacts, marks ambiguous outcomes unknown and preserves nonzero gate exit codes. Missing expected files cannot produce a successful overall exit. Console evidence inventory accepts the scoped recovery name. Independently verify the archive and manifest before relying on it.

## Integration inventory and adapter governance (IDP-11-001, IDP-11-017–019)

Configure `SAPLINGS_STARTER_ADAPTER_BINDINGS` on the starter backend as a JSON array of objects with provider (one of storage/mail/ses/sns/valkey/database), adapter (catalog ID), compatibleAdapters (catalog ID array), and dependencies (registered host dependency identifier array). This host-declared mapping is metadata, not proof of installation or connectivity.

The authenticated integration inventory is projected from canonical SDK integration-settings records with tenant-scoped pagination. Connect an application operator in the adapter workspace for that tenant and environment. Select a provider's managed adapter, prepare a revision, validate the exact draft bindings against the host, obtain independent approval and probe the active configuration. Credentials and binding values must remain host-controlled. Fixture results explicitly remain fixture evidence. A real provider requires its trusted host implementation and configuration.

Deactivation uses the revision-fenced revoke operation and denies subsequent active configuration resolution. Existing consumers must resolve every new invocation through the canonical fence. Rollback copies a previously approved compatible configuration into a new immutable draft, requiring independent approval. Replacement preview shows catalog capability IDs and binding differences plus canonical affected integration records and host-declared dependencies, with unresolved mappings and bounded traversal explicitly marked incomplete. It never applies a replacement and is an observed-page projection, not a transactional dependency snapshot.

## Implementation and acceptance record

| Tasks | Implementation / verification |
| --- | --- |
| IDP-10-035, 036, 038, 041, 042, 046, 052 | Signed projection, control mapping, expiry, trend, outage tests and SOP; full Console verification pending. |
| IDP-10-044 | Project/environment/release/UTC date dashboard and authoritative host binding; fixture tests added, execution pending. |
| IDP-10-048 | Dedicated Playwright journey for passed, failed, missing and stale states; execution pending. |
| IDP-10-049 | Canonical 45-gate registry, exact-head signed outcomes and conservative checklist; fixture tests added, execution pending. |
| IDP-10-050 | Recovery utility and exact attempt inventory; five isolated Node tests passed against files matching GitHub blob hashes. Live runner invocation not exercised. |
| IDP-11-001 | Canonical inventory, host mapping and revision-scoped setup/preflight; integration verification pending. |
| IDP-11-017, 019 | Revision-fenced deactivation and rollback draft; full Console verification pending. |
| IDP-11-018 | Scoped canonical inventory traversal and host-declared dependency impact; fixture tests added, execution pending. |

No CI workflow files edited, no CI troubleshooting. Local GitHub checkout was unavailable due to DNS resolution; full TypeScript, Vitest and Playwright suites were not executed. The batch tracker remains a historical queue snapshot, not proof of closure. Do not mark tasks acceptance-closed solely from these code changes.

Isolated verification command: `node --test console/test/batch-29-artifact-recovery.test.mjs` (5 passed). After building the Console, browser acceptance: `node console/test/batch-29-browser.mjs` (requires Playwright Chromium).


## PR #100 native adapter host

PR #100 ffab7d3, c90eef0, c934668: opt-in live scoped native adapter host for existing SQLite schema (read-only identity-fenced probe) and Resend sender-domain verification (fixed GET, no dispatch), exact host-controlled reference registry; fixture/live modes mutually exclusive. Other catalog providers and binding actual application consumers to active approved revisions remain unestablished. Native probe tests submitted, not executed. Needs enhancement.

Configure `SAPLINGS_CONSOLE_ADAPTER_NATIVE_BINDINGS` as JSON entries `{project,tenant,environment,adapter,bindings}`. Use `sqlite` with `filename: env:SAPLINGS_ADAPTER_DB` (existing SDK database only) or `resend` with exact `apiKey`, `from` dedicated `env:SAPLINGS_ADAPTER_*` references and `authorize: host:tenant-notification-authorizer`. This probe does not send emails or claim an installed application authorizer; Resend key requires domain read permission and a verified sender domain. Disable fixtures when using the native host. Remaining catalog adapter setup and actual active-revision consumption are pending. Batch 29: 14 Verification pending, 1 Needs enhancement.

## OIDC native probe extension

Auth0, Keycloak and WorkOS are now registered with exact host-only `issuer`, `audience`, `jwksUrl` references and `resolveMembership: host:tenant-membership-resolver`; Keycloak additionally requires `organizationClaim`. Issuer and JWKS must use trusted HTTPS on the same origin. The probe fetches only the configured discovery and key endpoints, rejects different advertised issuer/JWKS, and requires a usable RSA signing public key of at least 2048 bits. It never sends an access token, retrieves a membership, or follows redirects. This is discovery/key connectivity evidence, not token/audience or application consumer acceptance. Other providers and application consumption remain pending.


## Batch 29 scoped verification record — 2026-12-06

- IDP-10-050: PR #100 exact-head review 85cb2f0: Node v22.16.0, node --test console/test/batch-29-artifact-recovery.test.mjs, 5/5 passed, 0 failures/skips. Source blob 6738d9b83dc1c2dccc0ebf8b101d06fb06cba3b6; test blob 8d80b967daf4e51a6d1597a62c238dd0e92202b7. Actual temporary files and simulated artifact service exercised transient retry, ambiguous receipt, inventory outage, missing and complete evidence, preserving original gate exit. Closed for host-invoked recovery utility contract only; live Actions artifact service not executed.
- IDP-10-052: PR #100 85cb2f0/fd3e8d6: documentation acceptance by direct review of docs/CONSOLE_BATCH_29_EVIDENCE_SOP.md against scorecards.ts, routes/scorecards.ts, release-quality.ts and recovery utility. SOP covers exact project/environment/commit, independent policy review, signed evidence, freshness/revocation/expiry, unknown/outage, historical date filters, current-head release identity and independent certification, and gate-preserving recovery. Closed for documentation deliverable; runtime/browser/live acceptance remains separate.

The verified local recovery utility is not evidence of successful actual artifact-service upload or current release certification. Date/report UI fixes (fd3e8d6) have regression sources, not executed workspace acceptance. Batch 29 now 2 Closed, 12 Verification pending, 1 Needs enhancement. Run targeted Vitest, API and Playwright acceptance after checkout/build; keep IDP-11-001 open for actual governed provider consumption and remaining setup.
