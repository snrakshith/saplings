# Mobile engineering and release gates

This starter is a local reference, not a store-approved application or production API.

## Platform setup

- Use the repository-pinned Expo, React Native and React versions. Run the mobile check:expo
  script after dependency changes; commit the generated lockfile.
- Android: install Android Studio, SDK and emulator. With the local backend running, execute
  adb reverse tcp:3000 tcp:3000. iOS simulator: use macOS and Xcode.
- Run the mobile android or ios scripts to build locally. JavaScript export alone is not a native build.
- EAS preview profile is for internal distribution only; link your own EAS project and supply
  signing credentials. The local demo is not supported in release builds. Replace the local
  backend and implement verified native authentication before creating a store build.

## Security and operational acceptance

| Area          | Acceptance required before production                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Identity      | OIDC authorization code + PKCE using system browser; validated issuer, audience, state and nonce; verified backend token and revocation |
| Session       | SecureStore refresh token, rotation, expiry, logout, account switching and device-level recovery tests                                  |
| API           | TLS without redirects; server-side RBAC and tenant isolation, durable PostgreSQL, distributed rate limits and idempotency               |
| Offline       | Encrypted durable storage, bounded retention, conflict resolution, reconnect and account isolation tests                                |
| Push          | Permission UX, APNs/FCM or Expo provider, token lifecycle, consent, delivery receipts and revocation                                    |
| Billing       | Store billing adapter, server-side receipt verification, restore purchases, sandbox renewals and refunds                                |
| Privacy       | Consent, PII redaction, retention, account deletion, privacy manifest and store disclosures                                             |
| Monitoring    | Crash reporting, traces, alerting, release attribution and no token or PII in logs                                                      |
| Accessibility | VoiceOver, TalkBack, text scaling, touch targets, contrast and reduced-motion testing                                                   |
| Release       | Signed Android and iOS builds, device smoke tests, staged rollout and rollback procedure                                                |
| Supply chain  | Frozen lockfile, SCA, SAST, secrets scan, backend DAST, native binary assessment                                                        |

Do not bypass the local server's production-mode refusal. The native client uses a route
allowlist and timeout; React Native redirect handling must be verified on both platforms,
and production ingress must not redirect authenticated requests. The mock push simulator is
not an OS push provider. No payment or store credentials belong in the app bundle.

## Useful commands

- pnpm quickstart: install dependencies, create private local grants and start API/Expo.
- pnpm test: domain, API and mobile transport/outbox regression tests.
- pnpm build: API syntax check, strict TypeScript check and mobile JavaScript export.
- pnpm --filter './apps/mobile' check:expo: verify Expo dependency alignment.
- pnpm --filter './apps/mobile' android / ios: native toolchain verification.

Before any release, collect evidence from actual devices, provider sandboxes and backend
integration tests. Never mark the app production-ready based only on mock or JS tests.
