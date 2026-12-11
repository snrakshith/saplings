# Batch 02 — LMS implementation

Scope: extended implementation in PR #125, not production-certified. Batch 01 remains open for acceptance.

| Work package | Implemented in this iteration | Remaining |
| --- | --- | --- |
| SIZA-02-01 | Course and section authoring, draft reset on content changes, preview flag, submission for review, administrator publication approval, publication event | Versioned published snapshots, signed media storage, full author/editor separation, prerequisite enforcement, runtime tests |
| SIZA-02-02 | Catalog search/category query, free self-enrollment with atomic duplicate prevention, approval-required access and instructor approval UI | Cohorts, assignments, pagination UX, paid-course settlement, active member check at approval, integration tests |
| SIZA-02-03 | Learner player, bookmarked lessons, resume location, manual completion, per-learner/course/revision persistence | Server-verified media consumption if needed, accessibility, refresh/concurrency browser tests |
| SIZA-02-04 | Per-course assessment authoring, multiple choice, server scoring, max attempts, retry key and pass/fail feedback | Reusable question bank, question feedback and richer grading, database concurrency tests |
| SIZA-02-05 | Eligibility from published lessons and passing assessment, server-issued certificate ID, issue and expiry timestamps, downloadable JSON record, completion event | Recertification lifecycle, signed/PDF certificate, verification/revocation UI |
| SIZA-02-06 | Instructor report with enrollment/pending/active/completed/certified counts, enrollment administration, shared notification delivery | Attendance, scoped manager/team reporting, HR training sync, full analytics |

## Development setup

Use the existing Siza setup and the Batch 01 identity contract. Build the root Saplings workspace, install Siza dependencies, and start the gateway and domain services. MongoDB stores tenant-scoped courses and learning records; indexes are initialized at LMS startup. Authoring requires LMS write access; learners require LMS read access. A workspace admin explicitly approves publication. Editing course content returns it to draft and advances the content revision; learning records are revision-scoped. A published lesson can be previewed before enrollment only when marked as previewable. Other media URL fields are withheld from non-enrolled learners; external media hosting itself is not access-controlled by Siza. Completion is learner-declared rather than proof of media viewing. No money is charged, and positive-price courses require an instructor approval request; payment integration is not implemented.

## API additions

All paths are under /lms/api/courses.
- POST /:id/review/approve — administrator publication approval; PATCH /:id/status with published submits a draft for review.
- PUT /:id/assessment — bounded assessment authoring; changes require a new publication approval.
- GET /:id/enrollment-requests and POST /:id/enrollment-requests/:learner/approve.
- GET /:id/learning, PATCH /:id/learning (lesson action), POST /:id/learning/attempts, POST /:id/learning/certificate.
- GET /:id/learning/report — bounded instructor report.

## Verification

Locally executed the dependency-free shared identity and LMS learning-rules tests retrieved from the PR: 2 passed, 0 failed. These tests use mocked identity and in-memory lesson/assessment fixtures; they do not exercise the databases, actual authentication provider, browser, concurrency or event ingestion. No CI run was started. Before release, verify the full course authoring-to-approval flow, learner enrollment/approval, cross-tenant and answer-key denial, progress persistence, duplicate attempts, certificate expiry, source event replay and UI accessibility. Do not close items until acceptance evidence is recorded.

## Extended learning operations

Added cohort creation and enrollment assignment, reusable question banks, instructor attendance records, local active-member checks, and certificate verification/revocation APIs. Cohort assignment requests enrollment rather than automatically approving it. Certificate verification is limited to the learner or administrator. Recertification, paid settlement, HR synchronization, manager-level reporting and database/browser verification remain pending.
