# @saplings/authorization

Resource authorization and domain policies for SaaS applications.

## Install

```bash
pnpm add @saplings/authorization
```

This is a new workspace candidate; publish/install availability has not been verified. This transitional facade depends on @saplings/sdk; the SDK implementation remains authoritative.

## Public API

AccessService and DomainPolicyService.

## Integration and limitations

Derive actor context from verified authentication. Configure resource policies and verify negative tenant and permission cases.

Construct the service with the same trusted SDK dependencies as the unified SDK, or use the existing configured SDK instance. Do not create an independent store or duplicate provider state merely to consume this import path.

## Verification

Run `pnpm run build` and `pnpm test tests/saas-domain-entrypoints.test.mjs` in the repository. For a released package, verify the installed tarball and application-level negative cases. A workspace build is not production certification.
