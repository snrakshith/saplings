# Project self-service — parked external qualification register

**Parent tracker:** [project-self-serve.md](project-self-serve.md)  
**PR:** [#112](https://github.com/snrakshith/saplings/pull/112)  
**Decision date:** 2026-12-08  
**State:** Parked — external prerequisites not supplied. Do not remove original task IDs or lower acceptance criteria.

The two tasks below are explicitly deferred while local development continues. They remain release-blocking, are excluded only from the unparked development denominator, and are still counted in the full 100-task scope. Mock or local scan evidence never substitutes for live execution.

| ID | Priority | Owner role | Parked work | Reactivation trigger |
| --- | --- | --- | --- | --- |
| PSS-B10-004 | P0 | Platform / GitHub organization administrator + release engineering | Live golden path for all three existing templates | Dedicated isolated GitHub organization, approved GitHub App installation and team, independent signed template qualification for exact snapshot, workspace build and tests passed, explicit permission to create sandbox repositories |
| PSS-B10-005 | P0 | Security / integration engineering | Live permission, collision, rate-limit, timeout and policy-failure scenarios | B10-004 sandbox approved; controlled fault/permission test plan, disposable repositories and independent reviewer available |

## B10-004 — resume checklist

- Obtain the approved isolated organization and App with only the permissions required by the host contract. Configure secrets via host references; never paste credentials into the tracker.
- Independently qualify the three existing category outputs using the required scanner reports, signed snapshot/check mapping and verified standalone install/build/test evidence. Do not change templates to make this pass without separate approval.
- Execute preview → create private repository → publish exact source → verify Git tree and policy → register catalog for each qualified category. Record exact commit, immutable repository ID, operation ID, verification timestamp, and observed CI status in a redacted release record.
- Check no duplicate repository/registration from replay, and no live write outside the approved sandbox.
- Mark closed only after reviewer confirms all required receipts and evidence. If a category cannot qualify, leave its live option disabled.

## B10-005 — resume checklist

- Test missing/revoked permissions and wrong installation, pre-existing destination, rate limit, timeout/lost response, interrupted publication and required governance failure in the isolated sandbox.
- Verify no overwrite, force-push, public visibility, silent adoption or duplicate side effect. Reconcile only immutable verified receipts and retain uncertain outcomes for operator review.
- Capture sanitized provider response classes, operation IDs, policy observations and negative assertions. Use the explicit sandbox fault plan; never simulate faults against production repositories.
- Mark closed only with independent reviewer evidence.

## Dependency and resumption rules

- B05-010 live portion and B10-010 release evidence and sign-off depend on the parked tasks. Source-level implementation readiness does not remove these dependencies.
- Native live activation remains off until independent signed scanner evidence, host credentials, live sandbox approval and review are provided. Actual external scan reports, OTLP deployment verification and complete regression execution are outstanding; these are not silently treated as completed.
- Review this register at the next release-readiness review or when the sandbox and signed qualification evidence become available. The accountable roles above are role assignments, not confirmed named owners.
- Resume by updating both documents in the same PR (or its successor), adding commit/test evidence and redacted receipts. Keep the historical decision; change state only after the prerequisite is supplied.

## Resume log

| Date | Task | Evidence / decision | State |
| --- | --- | --- | --- |
| 2026-12-08 | B10-004 | External sandbox and exact qualified snapshots not supplied; parked by requested scope decision | Parked |
| 2026-12-08 | B10-005 | External controlled fault/permission qualification not supplied; parked by requested scope decision | Parked |
