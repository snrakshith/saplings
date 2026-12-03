# @saplings/data-exchange

Bounded import validation and column mapping for SaaS applications.

## Install

```bash
pnpm add @saplings/data-exchange
```

This is a new workspace candidate; publish/install availability has not been verified. The package has no runtime package dependencies.

## Public API

previewImport and validateImportColumns.

## Integration and limitations

Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access.

Call the helper with validated application data. Do not expose an unbounded import request or treat a calculation as authorization.

## Verification

Run `pnpm run build` and `pnpm test tests/saas-domain-entrypoints.test.mjs` in the repository. For a released package, verify the installed tarball and application-level negative cases. A workspace build is not production certification.
