# Batch 22 — engineering submission

Branch scope: IDP-06-040 through 049; IDP-07-006, 009, 015, 019, 023.

- 040–042: real hooks, state, asynchronous request simulation and nested validation/form controller examples; loading, empty, error, disabled and illustrative focus states.
- 043–044: labeled platform reference, canonical native typography/control metrics, shared versioned theme export, build-time selection from the actual shared icon catalog, size/reset/export. Actual device rendering remains unverified.
- 045: unsafe path segments and malformed placeholders rejected; plural placeholder checks are per variant; export denies incompatible/empty/extra translations.
- 046–048: dedicated Playwright script covers keyboard, errors, mobile viewport and archive byte digest; not executed in this submission.
- 049: template authoring SOP.
- 006: saved widget selection now affects KPI rendering; existing daily trends reused.
- 009: consent-gated Starter product.active.v1 example; signup/activation lifecycle examples remain open.
- 015: scope-local, transactional latest acceptance receipt and explicit freshness, no subject data; historical receipts are unknown.
- 019: completed UTC days and retained-history limit; pure unit test.
- 023: canonical Miner retention report on first UTC signup-day cohort; incomplete periods null, visual and table widget.
- Local Node 22 acceptance: exact Git blob 6620d225099c3c6ec0d42f311daeb9be9dd2b125 and test blob 8bb3a9ca480efdc2b95b822882ad9705f58afd38 verified; both UTC window tests passed (2/2). Additional tests: tests/console-batch-22.test.mjs and console/test/batch-22-browser.mjs (run after workspace build); these have not been executed.
- No workflow changes, no live provider claims, no canonical checklist changes pending acceptance. No integration or browser pass asserted.


## PR #100 canonical lifecycle examples

PR #100 b6f0869: Starter Services adds explicit consent-gated, signed-in signup and activation examples with canonical product taxonomy, UTC timestamps and stable request IDs across retries. Browser helper exact Git blob 5c83920e274a02fb6e0cfe272a5b5c9ec2db95b9; two isolated Node 22 browser-client cases passed with fetch doubles, including 403 no retry. Actual signup and activation milestones must be hooked to the host application; full Starter HTTP/browser acceptance unexecuted. Verification pending for the examples.

Starter Services examples explicitly label demonstration signup/activation; no fake automatic signup at login. Real applications must call after their actual lifecycle events using a stable event ID and consent. Verify browser buttons, 403 without consent, canonical taxonomy and analytics ingestion at exact PR head. Batch 22: 15 Verification pending, 0 documented development.
