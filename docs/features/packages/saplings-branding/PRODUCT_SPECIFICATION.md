# saplings-branding — @saplings/branding

Release: 0.17.0 · Product specification

## Purpose
Custom-domain input normalization. Provide a stable domain import contract for application developers while preserving the existing SDK composition model.

## Functional contract
normalizeCustomDomain. Own the bounded pure helper implementation; SDK import remains a compatibility view.

## Product requirements
- Expose only real supported operations and document dependencies.
- Preserve tenant and resource authorization where applicable.
- Return explicit validation errors and never claim external work has completed without evidence.

## Acceptance
Build and pack @saplings/branding from a frozen workspace install; verify its public exports, declarations, consuming application and negative cases. ASCII DNS names only. DNS ownership, uniqueness, certificate provisioning and routing are not implemented.

## Production boundary
ASCII DNS names only. DNS ownership, uniqueness, certificate provisioning and routing are not implemented. The package does not certify live provider behavior, security or deployment acceptance. Record source-bound test evidence before promotion.
