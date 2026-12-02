# Build verification record — 2 December 2026

For maintained commands and acceptance criteria, see [Testing and release acceptance](../sites/testing.mdx) ([published guide](https://snrakshith.github.io/saplings/testing/)). This file retains the historical reconciliation evidence and is not a parallel build guide.

## Baseline

The documentation reconciliation uses [main at 0a438a8](https://github.com/snrakshith/saplings/commit/0a438a80752c1805e3ee682a0d920cb8ce9cf1cd), merged 2 December 2026. It contains 42 package manifests, 182 original SaaS IDs and 41 scanner categories. The root version (0.17.0) is not the independently versioned package inventory.

At review, the baseline [CI run](https://github.com/snrakshith/saplings/actions/runs/46806017132) was in progress; [Documentation Pages](https://github.com/snrakshith/saplings/actions/runs/46806017155) and [npm Release](https://github.com/snrakshith/saplings/actions/runs/46806017176) had reported success. These are workflow statuses, not a production certification. Check the actual checkout and workflow logs before relying on any result.

## Evidence

The checked-in [evidence folder](evidence) and [readiness register](readiness/core-register.json) contain earlier snapshots. Treat their counts, versions, source hashes and blocked gates as historical until checked against current source. The previous v0.17.0 packaging snapshot (24 packages, 16 direct assertion smoke scenarios, offline Vitest limitations) is not a current build result; its records remain in Git history and the evidence folder.

The current documentation reconciliation statically checked package manifests, dossier triplet existence and referenced source paths. It did not execute pnpm, Vitest, the full feature generator, or live providers. Review CI before merging.
