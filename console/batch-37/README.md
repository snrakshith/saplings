# Batch 37 — live external acceptance

All 15 P0 tasks already have local simulation fixtures; the canonical status remains **External blocked** until real evidence is obtained and reviewed. This tool is an additional operator-run verifier, not a replacement for the root release gate, CI, provider-specific checks, or security review. It neither modifies the checklist nor provisions anything.

## Run

Use Node 22+, from repository root. No workspace dependency installation is needed for this verifier.

    node --test console/batch-37/verify.test.mjs
    node console/batch-37/verify.mjs /private/policy.json /private/bundle.json /private/evidence

The verifier exits 1 for a missing/invalid/blocked case. Successful output is EVIDENCE_VALIDATED_REQUIRES_RELEASE_APPROVAL, never production certification. It validates signed claims and evidence-byte hashes; the operator must ensure source keys represent actual independent live collectors and the reviewer inspects the contents. Synthetic tests deliberately sign synthetic claims to test the contract only; never reuse their keys or receipts. Never generate private keys or evidence in the repository. Use dedicated identities and restricted storage.

## Operator policy

Generate an intentionally incomplete starter policy and empty bundle outside the repository with the following commands (substitute the actual commit and unique campaign; use a private directory and umask 077):

    node console/batch-37/prepare.mjs policy OWNER/REPO COMMIT CAMPAIGN > /private/policy.json
    node console/batch-37/prepare.mjs bundle OWNER/REPO COMMIT CAMPAIGN > /private/bundle.json

Null values must be supplied by the operator; no live receipt or trusted key is generated. The exact expected fields and sources for each case are in policy.mjs. The policy has schema saplings-batch37-policy-v1, repository (owner/name), commit (40 lowercase hex), campaign (unique ID), maxAgeMs (60 seconds to 7 days), and tasks (all 15 IDs). Each task contains:

- scope: repository, commit, environment (staging/production), environmentId (actual provisioned environment identity), project, tenant (dedicated synthetic validation tenant), campaign. Use actual production observation for production-only rows. Never run destructive production probes from this utility.
- expected: exact keys referenced by $, > and < rules in policy.mjs. $ means equality; > and < are inclusive integer limits. @ denotes a scope field. Values must be set by the service owner before collection; no permissive defaults. Digests are sha256: plus 64 lowercase hex. Error rate is basis points. Recovery/RPO/latency/duration use milliseconds.
- sources: map of required source names to independently provisioned Ed25519 SPKI public PEM keys. reviewer: separate pinned Ed25519 public PEM. No repeated keys within one case.

## Bundle and signing contract

Bundle schema saplings-batch37-bundle-v1, cases array. Each case has taskId, observations, review. Each observation is an object {payload,signature}; payload has exactly schema (saplings-batch37-observation-v1), mode (live), taskId, source, scope, observedAt (UTC ISO timestamp with milliseconds), measurement (exact keys from policy.mjs), artifactSha256. The signature is unpadded base64url Ed25519 over UTF-8 JSON.stringify(payload), preserving key order. Use a pinned source key; do not reserialize between signing and bundling. Store source evidence bytes as <64 hex digest>.evidence in the private evidence directory. Different sources must have different evidence digests. For artifact observations the evidence bytes must be the exact artifact; for backup destination the bytes must be the actual encrypted backup. Each file is bounded to 256 MiB and symlinks are rejected. Keep artifacts free of credentials, tokens, user records and raw secret values. Encrypted backup material must remain in the restricted recovery environment.

Each review has {payload,signature}. Review payload contains exactly schema (saplings-batch37-review-v1), taskId, scope, reviewedAt, observations (source -> sha256 of UTF-8 JSON.stringify(observation payload)), policyDigest (sha256 of UTF-8 JSON.stringify(the exact task policy including pinned keys and thresholds)), decision (accepted). Reviewer signs only after inspecting original evidence and matching hashes, and must have a key distinct from each collector. Signatures bind a campaign and review binds the exact task policy, not a global replay database; use a new operator-pinned campaign for each acceptance run. Revoked keys must be removed from the trusted policy before evaluation.

## Read-only collectors included

    node console/batch-37/probes.mjs github OWNER/REPO COMMIT ARTIFACT_ID SHA256_DIGEST
    node console/batch-37/probes.mjs artifact /private/downloaded-artifact.zip
    node console/batch-37/probes.mjs tls staging.example.com

Inject SAPLINGS_ACCEPTANCE_GITHUB_TOKEN through the operator secret manager. It needs read-only repository/artifact permissions; do not put it in arguments or logs. The GitHub probe requires exact authenticated repository, commit and nonexpired artifact digest; fork-associated artifact records are rejected. It does not fetch job logs or modify workflows. Independently download the selected artifact through an approved channel, hash the actual bytes, and retain metadata and bytes separately. The TLS probe checks certificate trust, hostname, protocol and remaining validity against the default trust store; ingress proxy/cookie/CSRF acceptance is separate. These commands emit unsigned measurements, never trusted live receipts.

## External execution matrix

| Task | Actual collection and owner-controlled prerequisite |
| --- | --- |
| IDP-02-049 | Repository owner selects exact artifact ID/commit/digest; authenticated API plus independent downloaded bytes. |
| IDP-03-051 | Staging operator provisions disposable tenant through existing Console runtime; identity, gateway and database administrators independently verify tenant records, uniqueness and access. |
| IDP-03-052 | Test suspension in approved disposable tenant; identity verifies existing access and refresh denial, gateway denies protected requests, application denies provider calls, unrelated tenant remains healthy. Restore through normal governance. |
| IDP-04-051 | Enterprise IdP admin supplies trusted issuer/JWKS and test account; execute real PKCE, nonce, refresh replay, signing-key rotation and provider logout; browser owner verifies revoked session. |
| IDP-05-053 | Staging ingress owner supplies DNS/certificate and proxy boundary; use TLS probe, approved browser/ingress tests for secure cookies, CSRF, spoofed headers and backend isolation. |
| IDP-05-054 | DBA and incident commander approve a production failover drill or provide evidence of a real production recovery. Do not trigger production failover with this tool. Independent app observer measures recovery, integrity, duplicate writes and acknowledged writes lost. |
| IDP-05-055 | Backup owner retrieves encrypted artifact from real separate destination, then independent recovery operator uses console/ops/backup.mjs validate/recover on isolated encrypted volume; record RTO/RPO, integrity and authorization check. See console/batch-20/DISASTER_RECOVERY.md. |
| IDP-07-050 | Generated app owner emits a unique synthetic event; analytics owner verifies scope, persistence and no duplicate. |
| IDP-08-049 | Staging app owner consumes exact config revision/digest; check included/excluded cohorts and emergency disable. |
| IDP-09-049 | AWS staging operator uses existing host-bound deployment workflow; independent cloud and Kubernetes observers verify exact account/region/resource, immutable image, readiness and app health. |
| IDP-09-050 | Infisical admin rotates a disposable credential under approved change; verify distinct provider versions, current controller generation, application reconciliation and old credential denial; never export values. |
| IDP-09-051 | Production telemetry owner correlates the same approved synthetic request across real metrics, logs and traces with tenant scope and redaction checks. |
| IDP-10-053 | Release/security owner verifies actual signed build provenance against trusted issuer, builder, commit and artifact subject using approved attestation tooling; independently hash exact binary. A fixture signature or scorecard signature alone is not build provenance. |
| IDP-10-054 | Staging owner explicitly approves bounded load profile, thresholds and authorized security test; independent security reviewer records zero unresolved high/critical issues and isolation/rate-limit assertions. Do not aim load at production. |
| IDP-11-049 | Integration owner selects adapter and real sandbox account; verify credentials via actual provider, successful operation, negative/failure handling, scope denial and independent receipt/cleanup. Never include credentials in the evidence. |

The test fixtures and all remaining code gaps are tracked in console/fixtures/external-acceptance.json. This verifier adds no direct mutation provider for the 15 tasks; collection for all sources other than the three read-only probes must be supplied by approved host operators. No status changes from mock evidence.
