# xlox-ui — xlox-ui

Release: 0.17.0 · Product specification

## Purpose and users
Maintain xlox-ui as a private workspace in the unified platform.

**Primary consumer:** SDK/platform maintainer.

## Functional contract
Private workspace entry points: .. This is not a published npm package.

## Product requirements
- Expose documented operations only; return an explicit failure rather than silently reporting success when unavailable.
- Validate package exports, type declarations, dependency and peer boundaries, runtime/dev separation, clean install and actual consumer example.
- Preserve existing public API compatibility unless a documented migration is required.

## User journey and outcomes
1. Consumer configures the feature and prerequisites in the appropriate application/workspace.
2. Consumer invokes the documented API, suite or control; implementation validates its input and scope.
3. Success or explicit error is returned; durable or external effects are reconciled where applicable.
4. Owner reviews evidence and uses the documented recovery path when a prerequisite or operation fails.

## Acceptance
Build and typecheck xlox-ui from a clean frozen pnpm install; verify its workspace entry points and consumer integration where applicable. Do not publish this private workspace.

## Scope and non-goals
Package-level compilation or registration is not per-feature functional completeness; see feature dossiers and release blockers.

## Status
Private workspace; local build and integration acceptance open. This is a specification for the current and target behavior, not a production certification.

[Technical specification](TECHNICAL_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
