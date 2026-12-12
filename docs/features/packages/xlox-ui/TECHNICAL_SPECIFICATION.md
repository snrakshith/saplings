# xlox-ui — xlox-ui

Release: 0.17.0 · Technical specification

## Implementation status
Private workspace; local build and integration acceptance open. Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Source of truth
- `packages/xlox-ui/package.json`
- `packages/xlox-ui/src`

## Public contract / current implementation
```json
{
  "name": "xlox-ui",
  "version": "0.1.0",
  "private": true,
  "dependencies": {
    "@emotion/react": "^11.13.3",
    "@emotion/styled": "^11.13.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  }
}
```

## Configuration and dependencies
Dependencies: @emotion/react, @emotion/styled, react, react-dom. Peer dependencies: none.

## Execution, persistence and consistency
Compile types and code, enforce package export map, verify dependency graph and clean consuming application; keep dev-only quality out of runtime.

## Security boundary
Review dependency/SBOM, supply-chain integrity, public exports, secret handling and independent security audit where applicable.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Build/typecheck results, package/bundle size, dependency audit, consumer test results.

## Verification design
Build and typecheck xlox-ui from a clean frozen pnpm install; verify its workspace entry points and consumer integration where applicable. Do not publish this private workspace.

## Deployment and compatibility
Use pnpm workspace builds and the matching package manifest versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
