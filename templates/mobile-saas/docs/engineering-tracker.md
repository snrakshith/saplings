# Mobile package-first engineering tracker

## Implemented in source

- P0: 27 TypeScript screens grouped by eight features, typed routes, validated JSON document
  persistence, serialized mutations and local workspace route gating.
- P0: reusable bearer transport, rotating token lifecycle and exact HTTPS route allowlist.
  Native link events are wired to the allowlist; domain association is deployment-specific.
- P1: local task CRUD, search, profile, settings, inbox, feedback and plan selection.
- P1: consent-gated aggregate diagnostics through @saplings/observability/native.
  Counters are in-memory, bounded, contain no payloads and clear on consent revocation.
- P1: local release policy and deterministic feature rollout through @saplings/remote-config/browser.
  The settings screen controls a real dashboard feature and can disable it immediately.
- P2: feature folders, native UI primitives, typed global style slots, per-instance styles,
  screen/component StyleSheet examples and Storybook examples.
- P2: seven category templates; redundant standalone project-management, white-label-saas
  and ai-saas templates removed. The separate starter project-management scaffold remains.

## Remaining qualification and integration

- P0: production Kingsman OIDC/PKCE login, authenticated connected repository,
  PostgreSQL/Harbor ingress, verified Android App Links/iOS Universal Links,
  signed release and device acceptance.
- P1: full translation catalog/RTL, OS push and store receipt verification,
  external telemetry and crash reporting, camera/biometrics/uploads and connected
  synchronization/conflict resolution.
- P2: production release distribution and remote rollback, complete native Storybook
  acceptance and binary security scanning.

The local workspace is not authentication, local plan selection is not payment,
and AsyncStorage is not a secure credential store. Source changes and mock behavior
do not establish production readiness. Require successful CI and device evidence.
