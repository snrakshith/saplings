# @saplings/reporting

Bounded UTC reporting interval for SaaS applications.

## Install

```bash
pnpm add @saplings/reporting
```

This is a new workspace candidate; publish/install availability has not been verified. The package has no runtime package dependencies.

## Public API

reportingWindow.

## Integration and limitations

Pure time-window helper. Query authorization, reporting schedules, export and data retention remain application-owned.

Call the helper with validated application data. Do not expose an unbounded import request or treat a calculation as authorization.

## Verification

Run `pnpm run build` and `pnpm test tests/saas-domain-entrypoints.test.mjs` in the repository. For a released package, verify the installed tarball and application-level negative cases. A workspace build is not production certification.
