# saplings-data-exchange — @saplings/data-exchange

Release: 0.17.0 · Product specification

## Purpose
Bounded import validation and column mapping. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
previewImport and validateImportColumns. Own the bounded pure helper implementation; SDK import remains a compatibility view.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/data-exchange from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access.

## Production boundary
Preview-only: does not parse CSV/XLSX, write rows, or establish import authorization. Application owns persistence and row-level access. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
