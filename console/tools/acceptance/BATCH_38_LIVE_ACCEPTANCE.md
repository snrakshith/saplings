# Batch 38 — live acceptance runbook

Scope: IDP-12-024, IDP-12-036, IDP-12-046, IDP-12-083 and IDP-12-109.
The other ten assigned tasks are already historically closed. This runbook does not alter
the canonical checklist or certify live providers.

## Prerequisites

- A clean checkout of the candidate commit, repository-pinned Node, built runtime and a
  disposable, explicitly approved sandbox with separate test tenants.
- Real sandbox provider accounts, limited credentials obtained through the existing
  secret-management process, an independent HTTPS webhook receiver, and a customer runtime.
- A trusted operator-owned ES module located outside the checkout. Do not use production
  accounts, real customer data, arbitrary untrusted code, or shared storage buckets.
- Use dedicated resources and idempotency keys. Verify cleanup after each check. Do not
  put tokens, email addresses, payloads, signed URLs, or sensitive provider IDs in reports.
  Use opaque, non-secret references to access-controlled original evidence.

## Execute provider scenarios

| Task | Actions and original evidence to retain |
| --- | --- |
| IDP-12-024 | Make a sandbox payment using the configured provider; verify the provider's signed callback against the original raw body; match settlement, currency and amount to the ledger; replay the same event and prove no duplicate settlement. Retain payment, callback and settlement references. |
| IDP-12-036 | Deliver a notification to a controlled recipient using the actual configured provider; confirm provider receipt and target delivery; test tenant scope against a different test tenant. Retain provider receipt and recipient evidence. Provider queue acceptance alone is insufficient. |
| IDP-12-046 | Send a signed event to the independent receiver; verify signature, receiver receipt, tampered signature rejection and replay rejection using the real delivery workflow. Retain delivery and receiver references. |
| IDP-12-083 | Create disposable versioned objects through the configured S3/MinIO integration; force at least two pages; verify versions, deny foreign-tenant access, check quota before and after authorized version deletion and confirm provider deletion. Retain pagination, version, permission, quota and deletion evidence. |
| IDP-12-109 | Exercise membership, billing and support flows through the deployed customer runtime, not the fixture store; verify records and foreign-tenant denial with an independent second tenant. Retain membership, billing and support references. |

Each live check must fail if its negative control or cleanup fails. Do not implement
checks that merely return constants. Existing console fixtures are useful for rehearsal
but cannot establish these outcomes. Provider-specific implementations and access remain
operator responsibilities.

## Operator module contract

Export a non-secret `environmentId` and a `checks` object keyed by the five task IDs.
Each async check receives `{ environmentId, sourceCommit }` and must perform its live
scenario and return `{ verified: true, mode: 'live-sandbox', refs, checks }` only if
all observations succeed. Use the following exact reference and assertion keys.

| Task | Required refs | Required boolean checks (all true) |
| --- | --- | --- |
| IDP-12-024 | signedWebhookRef, settlementRef, paymentRef | signatureVerified, settlementMatched, currencyAndAmountMatched, replayRejected |
| IDP-12-036 | providerReceiptRef, recipientEvidenceRef | deliveryConfirmed, targetRecipientMatched, tenantScopeVerified |
| IDP-12-046 | signedDeliveryRef, receiverReceiptRef | externalReceiverConfirmed, signatureVerified, tamperedSignatureRejected, replayRejected |
| IDP-12-083 | paginationRef, versionRef, permissionRef, quotaRef, deletionRef | paginationComplete, versionVerified, foreignAccessDenied, quotaReconciled, deletionVerified |
| IDP-12-109 | membershipRef, billingRef, supportRef | membershipVerified, billingVerified, supportVerified, foreignTenantDenied |

References must be distinct per task and contain 1–128 ASCII letters/digits or
the punctuation accepted by the collector. Do not return URLs, credentials or
fixture-like references. The collector allowlists only these fields and suppresses
provider exception details. It does not authenticate the claims or independently
fetch original provider records; a trusted module and reviewer are essential.
A string label cannot establish whether evidence actually came from a live system.

## Commands

From the repository root:

```bash
node --test console/tools/acceptance/batch-38-acceptance.suite.mjs

# Only after explicit sandbox authorization:
SAPLING_SANDBOX_CONFIRM=yes \
SAPLING_BATCH_38_TEST_MODULE=/secure/operator/batch38-live.mjs \
SAPLING_BATCH_38_OUTPUT=/secure/evidence/batch38-candidate.json \
node console/tools/acceptance/batch-38-acceptance.mjs
```

The output file must not already exist. Missing approval, a dirty checkout,
missing/failed checks, or incomplete evidence cause a nonzero exit. An exit of zero
means only that the structured claims were collected, not that production acceptance
or independent review passed. Do not execute with production credentials. Run the
existing repository-wide provider/release acceptance separately if required.

## Review and closure

1. For each task, independently compare the report against the original access-controlled
   provider observations and negative-control results. Verify candidate commit, sandbox,
   timestamps, provenance, isolation, and cleanup. Keep redacted evidence references.
2. Record the exact accepted commit, reviewer, evidence location and SHA-256 of the retained
   evidence in the canonical engineering checklist; append the required dated history.
   A missing provider, failure, or unreviewed claim stays External blocked.
3. Regenerate the HTML projection using
   `node docs/generate-console-idp-checklist.mjs` and
   `node docs/generate-console-idp-checklist.mjs --check` only when the tracker changes.
4. The batch plan is an immutable assignment snapshot; do not change it to claim closure.

No CI troubleshooting or workflow edits are required for this runbook. This is
operator acceptance preparation; the live executions and independent sign-off remain
outstanding until the required infrastructure and credentials are available.
