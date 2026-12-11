# Native mobile release and acceptance

The default application uses the single bundled JSON seed and a writable device-local document.
No live API is required. Local access is not identity verification. The API transport, secure
outbox and SQLite-backed local API from the earlier foundation are retained for connected
integration, but are not the active data source for the new screens.

## Acceptance

- Verify all 27 navigation routes in Android and iOS.
- Run the Maestro local workspace flow for task creation and theme selection.
- Restart the app and verify tasks, profile, preferences, inbox, feedback and plan selection persist.
- Verify native accessibility, contrast, font scaling and device permissions.
- Verify native dependencies, Gradle, CocoaPods, signing and binary scans before release.
- Connect Kingsman OIDC, verified memberships, durable PostgreSQL and Harbor before deploying
  a connected multi-tenant service.
- Integrate live APNs/FCM and store billing, receipt verification, secure deep links, and telemetry
  before advertising these capabilities.
- The local data store is not encrypted. Never store credentials or sensitive customer data there.
  Use native secure storage for credentials when integrating OIDC.
- Publish or locally pack updated Saplings packages before installing generated projects.

## Local policies

The release policy is persisted in the workspace JSON document, with safe defaults for older
v1 documents. A rollback disables the experimental dashboard feature. This does not replace
store binary rollout or server-published remote configuration. Local telemetry has no external
exporter. Configure a verified app link domain and OS associations before release.

## Repository acceptance gate

The root CI generated-mobile job builds and packs the current Saplings packages, materializes
the actual mobile-saas template through the CLI, installs the disposable workspace with local
package overrides, runs its tests and TypeScript check, and creates Android/iOS Metro bundles.
This is independent from native Gradle and Xcode compilation and physical-device qualification.
