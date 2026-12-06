# Batch 29 — evidence recalculation and adapter governance

## Evidence SOP (IDP-10-052)

1. Select the authorized project and environment and the exact 40-character candidate commit. Do not substitute a previous run or a nearby commit. Generated software release records do not currently establish a repository-head binding.
2. Load the active independently approved policy. Optional rule control identifiers map controls to evidence; exceptions require a ticket and expiry. Expired exceptions fail the policy. An unexpired exception does not certify a failed observation.
3. Obtain signed evidence from a trusted host producer. The Ed25519 statement binds project, environment, commit, source, context, times and the SHA-256 artifact digest. Submit via the existing ingestion route. Never upload signing private keys.
4. For measurement schema `saplings-scorecard-measurements-v1`, supply kind and data. Tests: passed/failed/skipped nonnegative counts; pass rate excludes skipped, zero executed is unknown. Accessibility: automatedPassed, automatedFailed, manualPassed, manualFailed and manualEvidenceDigest (64 hex or null). A manual digest is a producer assertion, not independent verification of the underlying review. Dependencies: entries with name, installed and latest (null when unknown); unknown latest versions keep the score unknown. Outage: metrics array; the signed outage supersedes the older observation, never becomes a passing value.
5. Re-evaluate on every policy approval, evidence submission, key revocation, exception expiry or candidate change. Freshness and trust are checked at read time. Date-filtered trends are historical only; do not certify from a trend. Export the report and advisory checklist with scope and evidence digests.
6. For GitHub artifact inventory errors retry the same run and commit. Reject a changed attempt during retry; explicitly load a new run if required. Preserve job conclusions and mark unavailable artifact evidence unknown. This does not retry actual CI artifact uploads or modify CI workflows.
7. Independently verify the authoritative release head, all required gates, exact attempt and artifacts before release. The generated checklist only enumerates configured advisory scorecard rules, not a complete release certification.

## Adapter governance

Deactivation uses the existing revision-fenced revoke operation and denies subsequent active configuration resolution. Existing consumers must resolve every new invocation through the canonical fence. A rollback copies a previously approved compatible configuration into a new immutable draft, requiring independent approval. Replacement preview lists catalog capability IDs and required binding differences; full canonical integration dependency impact remains unverified. Never infer that a provider is installed, connected or live-verified from configuration metadata.

## Implementation evidence and outstanding verification

Regression tests added to existing scorecard, adapter and GitHub evidence suites; not executed in this connector-only session. No CI workflow edits or troubleshooting.

| Tasks | Scope |
| --- | --- |
| IDP-10-035, 036, 038, 041, 042, 046, 052 | Signed measurement projection, control mapping, expiry, trend presentation, outage regression and SOP; local verification pending. |
| IDP-10-044 | Project/environment/commit and trend date filters; authoritative release binding remains missing. |
| IDP-10-048 | Dedicated Playwright journey added for passed, failed, missing and stale states; execution outstanding. |
| IDP-10-049 | Advisory checklist only; required current-head release gate inventory still outstanding. |
| IDP-10-050 | Artifact inventory recovery preserves job results; actual upload recovery still outstanding. |
| IDP-11-001 | Integration inventory displayed; full provider setup still missing. |
| IDP-11-017, 019 | Revision-fenced deactivation and rollback draft; local verification pending. |
| IDP-11-018 | Catalog replacement preview; actual integration and dependency mapping still outstanding. |

The canonical tracker is intentionally not marked closed on unexecuted or incomplete acceptance.

Browser command after building the console: `node console/test/batch-29-browser.mjs`. Requires installed Playwright Chromium. No workflow changes.
