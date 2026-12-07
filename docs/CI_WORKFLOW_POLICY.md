# CI workflow execution policy

CI runs once per pull request revision, on pushes to main/develop, and manually on any branch. Feature-branch pushes do not start a second copy of CI; open a PR or dispatch CI to validate a feature branch. Required job names are preserved. PR quality runs cancel superseded revisions; the most recent revision still runs the full browser and durable Starter journeys.

| Workflow / check | Cadence |
| --- | --- |
| CI formatting, lint, typechecks, complete unit suite with coverage, integration, packaging, IaC/Helm and mobile generation | Every PR; main/develop push; manual |
| PR browser and durable Starter journeys | Every PR; manual |
| DevSecOps SAST, SCA, IaC, container, DAST | Every PR; main push; manual release |
| CI Gitleaks secret scan (`gitleaks` job, included in `CI required`) | Every PR |
| Documentation Pages build | Documentation or relevant package/tooling change; manual |
| Documentation Pages upload and deploy | Main only, after successful build |
| npm release | Main push; manual preview/release |
| Local loopback load test | Weekly Monday 03:00 UTC (08:30 IST), or manual scheduled workflow |
| Extended quality profiles | Weekly/manual when SAPLING_ENABLE_SCHEDULED_QUALITY=true |

The coverage command executes the complete Vitest suite; CI no longer runs that exact suite twice. The weekly local load job has no cloud credentials and runs independently of the extended quality feature flag. Cross-tenant authorization is still checked by the unit/integration suites on each PR. This local load exercise is not a production performance test.

Do not move SAST, secret detection, dependency audits or runtime security gates to a weekly-only schedule. Before making further path-based job reductions, verify branch protection and the dependency graph; skipping a required workflow with workflow-level paths can leave its check pending. Gitleaks runs in parallel inside CI with full history and read-only permissions. Before merging the workflow migration, verify that branch protection accepts the `gitleaks` check in CI or requires `CI required`; migrate any rule pinned to the removed standalone workflow. Repository protection settings are not changed by this PR. Manual release gates and immutable evidence remain intact.

The Pages generator now converts checked-in package-relative document links to repository source URLs, preserving anchors and fenced snippets. Invalid relative destinations fail docs:site:check with an explicit error instead of reaching Mintlify export.

Known SAST findings require separate review of the exact SARIF data flows. No suppression, severity downgrade or policy exception is introduced here.
