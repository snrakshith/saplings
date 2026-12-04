# Mobile package-first tracker

- P0 implemented in code: separate TypeScript screens, typed local document, serialized durable
  mutations, route gating for local workspace access, native theme and navigation.
- P0 open: actual identity verification, native OIDC/PKCE, production PostgreSQL/Harbor,
  signed native release, device tests and secure deep links.
- P1 implemented in code: local task creation/completion/removal, search, profile editing,
  settings, inbox read status, local feedback and plan selection; reusable document persistence
  in state and reusable native components in murph-appui.
- P1 partial: locale preference and localized greeting, local consent, feature toggle,
  device settings link. Existing client/offline/remote-config APIs are retained for connected mode.
- P1 open: full translations/RTL, real push, store receipts, telemetry, media/biometrics,
  connected synchronization and conflict resolution.
- P2 implemented in code: individual screen modules and registry, package ownership and
  one JSON seed. P2 open: native Storybook coverage, staged rollout and rollback.

All implementation claims require final CI and device verification.
