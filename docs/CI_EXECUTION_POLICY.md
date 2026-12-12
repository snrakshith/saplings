# CI execution policy

## Intended automatic execution (currently paused in part)

**Current source state (12 December 2026):** [CI](../.github/workflows/ci.yml), [Documentation Pages](../.github/workflows/docs-pages.yml), and [DevSecOps](../.github/workflows/devsecops.yml) have their pull-request triggers commented out to conserve Actions usage; DevSecOps also has its scheduled trigger commented out. All three retain manual dispatch. [Scheduled Quality](../.github/workflows/quality-scheduled.yml) still has its Monday 04:30 UTC schedule and uses the [fortnightly gate](../.github/workflows/fortnightly-gate.yml). [npm Release](../.github/workflows/npm-release.yml) is manual-only on main. No push-triggered workflow is declared in the reviewed YAML. The following bullets describe the target policy to restore, not checks currently running automatically. Restore and validate the paused triggers before release; do not interpret missing checks as passing.

- All automatic change-triggered checks run only on pull requests targeting `main`. A PR may originate from `develop` or a feature branch, but its checks execute on the PR merge ref. No push-triggered workflows exist on `main`, `develop` or feature branches. PRs targeting `develop` do not run these checks.
- CI, Documentation Pages (build and validation only), DevSecOps (SAST, supply chain and IaC), and Gitleaks within CI run on every PR targeting `main`, with no workflow path filters that could leave required checks pending.
- The four required check contexts are `CI required`, `Documentation required`, `DevSecOps required` and `gitleaks`. The first three aggregate their mandatory jobs and fail when any dependency fails, is skipped or is cancelled. Gitleaks is a job within CI, not a separate workflow. Full browser/runtime security and scheduled quality are not PR gates.
- The previously agreed fortnightly DevSecOps and Quality checks remain intentional exceptions to PR-only change-triggered execution. They run on default branch main at 10:00 IST (04:30 UTC) every other Monday, anchored to 7 December 2026. Both share the calendar gate. Extended quality remains opt-in via SAPLING_ENABLE_SCHEDULED_QUALITY. No automatic push or merge starts them.

The scheduled local loopback load job is independent of the extended quality opt-in flag and subject to the shared calendar gate. Local load results are not production performance qualification.

## Manual operations

- Documentation Pages is deployed only through manual workflow dispatch on main, after a successful build. A merge no longer automatically publishes the site.
- npm Release is manual-only on main. Preview defaults to true; explicitly select false for an authorized Changesets release. Release packaging and verification are unchanged.
- For a Starter image release, manually run CI on the current main commit first. DevSecOps manual promotion still requires all security jobs to pass, a successful manual CI run for the exact main SHA, environment approval and the current-main guard. Do not substitute older PR evidence for exact-commit release validation.
- Manual CI, DevSecOps and Quality are restricted to main (PR validation remains allowed where configured). GitHub can accept a manual dispatch on another ref, but execution jobs skip. There is no automatic execution on develop.

## Activate merge protection

Workflow YAML cannot enable repository rules. A repository administrator must import [the main ruleset](../.github/rulesets/main-pr-checks.json) under Settings > Rules > Rulesets, or configure equivalent branch protection for main. The checked-in ruleset is a configuration template, not automatically applied.

Require a pull request before merging, require the four checks listed above, require the branch to be up to date, prevent force pushes and deletion, and use no bypass actors (including administrators). The template requires zero approving reviews because this policy is about passing pipelines; review requirements can be added separately. Keep any existing stronger rules. If GitHub offers a source for the required checks, select GitHub Actions.

Do not activate the required checks while the PR triggers remain paused. Before activating the ruleset, verify that each named check appears on a PR and that a failing check blocks merge. Do not delete existing required checks until the replacement checks have been observed and configured. A PR to develop cannot have the same required checks because workflows intentionally do not target develop.

## Historical policy and documentation generation

The [superseded workflow policy](https://github.com/snrakshith/saplings/blob/dd8d8c5b023f69317d8ca30128869446d1acfb8e/docs/CI_WORKFLOW_POLICY.md) is retained in Git history. Do not reduce security coverage, downgrade findings or bypass required checks. The Pages generator validates package-relative document destinations; use `pnpm run docs:site:check` and the current source scripts for the maintained behavior.

## Known outstanding security findings

Previously, CodeQL flagged missing-rate-limiting findings in console and Starter routes despite existing custom enforcement. No findings are suppressed and the policy remains fail-closed. Any remaining security failure blocks the required DevSecOps check.
