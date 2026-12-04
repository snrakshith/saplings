# Native mobile engineering and release gates

## Implemented examples

- Welcome (public route)
- Sign in (public route)
- Help and FAQ (public route)
- About this app (public route)
- Privacy and consent (public route)
- Home (private route)
- Dashboard (private route)
- Tasks (private route)
- Create task (private route)
- Search (private route)
- Offline queue (private route)
- Notification inbox (private route)
- Push simulator (private route)
- Profile (private route)
- Edit profile (private route)
- Settings (private route)
- Appearance (private route)
- Language (private route)
- Accessibility (private route)
- Security (private route)
- Permissions (private route)
- Plans and billing (private route)
- Usage (private route)
- Feature flags (private route)
- Diagnostics (private route)
- Support (private route)
- Feedback (private route)

The native stack only mounts private routes after verified local sign-in. The demo remains
debug-only. Preferences are device-local, encrypted with native secure storage; profile edits,
notification inbox, mock subscription and feedback are session-local examples. The language
example changes the greeting, not the entire application. Push and store billing do not contact
providers. The application uses Murph AppUI theme context and React Native controls.

## Native verification

The generated workspace includes a dedicated native CI workflow for Android debug APK
and unsigned iOS simulator builds, in addition to the shared dependency, secrets and
static-analysis jobs. Commit native sources and the lockfile first. The Maestro guest
smoke flow is runnable on an installed debug build and does not require credentials.
These gates are not evidence of a completed native build until they pass.

## Native release checklist

- Replace the generated bundle and application IDs, product branding and signing identities.
- Confirm the launcher icon and native launch screen on physical iOS and Android devices.
- Verify the CLI-generated Gradle and CocoaPods project, autolinking and dependency lockfile.
- Integrate Kingsman OIDC via authorization code with PKCE, rotation and backend validation.
- Deploy durable tenant-scoped database, Harbor ingress, distributed limits and idempotency.
- Verify HTTPS configuration and native redirect handling; never enable debug cleartext in release.
- Integrate APNs/FCM permissions, push token lifecycle and provider receipts.
- Integrate store SDKs and server-side purchase verification, refunds and restore.
- Expand encrypted offline storage, conflict resolution, background scheduling and device-level reconnect verification.
- Add complete translations, RTL, secure deep linking, biometric reauthentication and media upload.
- Add consent-bound crash reporting, traces, remote feature flags and privacy-safe analytics.
- Extend the Maestro guest smoke test with authenticated flows, component tests, signed builds,
  binary security scans and staged rollout.
- Verify TalkBack, VoiceOver, font scaling, reduced motion and accessibility contrast.
- Complete privacy notices, deletion, data retention and store review requirements.

No live provider qualification or native device evidence is implied by JS tests.

## Package ownership

The mobile template consumes bearer transport from @saplings/client, bounded encrypted-storage
queue policy from @saplings/offline, asynchronous persistence from @saplings/state, and
translation from @saplings/i18n. Only native storage adapters and task-specific validation
remain in the template. Build and locally pack the changed packages or publish the changeset
versions before installing a generated project from a registry.

The remote-config browser entry point also exports a platform-neutral scoped reader. The mobile
feature-flags screen reads authenticated server capabilities, uses restrictive fallback values,
and refreshes with task synchronization. This is not a production remote-config administration
workflow. The client token-session lifecycle is available for native OIDC adapters; the current
mobile app still uses debug-only local grants.

Local task records, idempotency keys and mock push receipts now survive API restarts through
the SQLiteStore exported by @saplings/adapters. This is a single-host
local development reference, not a PostgreSQL/HA or production ingress deployment.
