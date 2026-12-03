# @saplings/growth

Referral eligibility policy for SaaS applications.

## Install

```bash
pnpm add @saplings/growth
```

This is a new workspace candidate; publish/install availability has not been verified. The package has no runtime package dependencies.

## Public API

referralEligible.

## Integration and limitations

Pure eligibility only. Durable unique claims, attribution and financial credit posting remain application-owned.

Call the helper with validated application data. Do not expose an unbounded import request or treat a calculation as authorization.

## Verification

Run `pnpm run build` and `pnpm test tests/saas-domain-entrypoints.test.mjs` in the repository. For a released package, verify the installed tarball and application-level negative cases. A workspace build is not production certification.
