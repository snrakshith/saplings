# CI execution policy

- CI remains required for pull requests and main/develop pushes; full build, unit, integration, format, lint and infrastructure validation are unchanged.
- Documentation Pages builds and validates changes to documentation and its inputs.
- Secret scan runs once on each PR. DevSecOps does not duplicate Gitleaks on PRs; its scheduled/manual run still scans secrets.
- DevSecOps runs SAST, dependency and IaC checks on relevant code/config PRs. It has no automatic main-push trigger, avoiding a second full scan immediately after merge. Container scans, SBOM and disposable ZAP run every other Monday at 10:00 IST (04:30 UTC) and on manual dispatch. Release promotion still requires every security job to pass on the current main revision.
- The single Scheduled Quality workflow executes the former PR browser and durable Starter jobs plus local load checks every other Monday at 10:00 IST (04:30 UTC) or on manual request. Extended suites remain opt-in through SAPLING_ENABLE_SCHEDULED_QUALITY because they require additional engines.
- For changes affecting security-sensitive or browser-critical behavior, manually run the appropriate full verification before merging or releasing. Do not treat scheduled checks as evidence for an untested commit.
- Existing repository branch-protection required checks must be reviewed when workflow names/triggers change. Do not remove the CI check, or mark a failed security scan successful.

Both workflows share a fortnightly calendar gate anchored to Monday, 7 December 2026. GitHub Actions wakes the lightweight gate each Monday at 04:30 UTC; heavy jobs skip alternate weeks. Manual dispatch and relevant PR checks bypass the gate. Scheduled starts are best effort and may be delayed by GitHub.

## Known outstanding security findings

The CodeQL SARIF policy failed on six missing-rate-limiting findings in console/src/server/app.ts, templates/starter/backend/src/features/category.ts and tests/console-project-discovery.test.mjs. The application already has consoleRateLimit and category peer/actor StoreRateState enforcement. Review analyzer recognition and verify runtime coverage; no findings are suppressed and the policy remains fail-closed.
