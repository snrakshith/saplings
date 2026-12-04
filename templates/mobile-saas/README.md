# mobile-saas

Native Android/iOS task capture.

Generate with `sapling create --template mobile-saas --path ./my-app --name my-app --confirm`. Run `pnpm install`, `pnpm test`, and `pnpm build` in the generated project. Exact SDK versions are substituted by the generator; use released or locally packed SDK packages.

## Local runtime

Set distinct random 32-character or longer `DEMO_OWNER_TOKEN` and `DEMO_VIEWER_TOKEN` environment variables. Run `pnpm dev`. The API binds to loopback port 3000. Start Expo on a simulator or Android emulator with adb reverse tcp:3000 tcp:3000; EXPO_PUBLIC_API_URL defaults to loopback. Run expo install --check and native builds on the appropriate toolchain.

## Remaining production work

Device build verification, offline synchronization, push and store billing. The local runtime uses an in-memory SDK store and explicit local grants, rejects production mode, and does not integrate live providers. Replace with verified Kingsman authentication, durable database, distributed controls and deployment evidence.

## Offline outbox

Tasks are queued in Expo SecureStore using an account-token-derived key and replayed in order through `@saplings/offline`, with the original idempotency key. Five small tasks are supported; queue entries survive app restarts when the device store is available. Re-enter the same token to reopen the queue. Sign-out clears in-memory identity and data, and the user can explicitly discard pending tasks. The local API credentials are still demo-only; native OIDC, push and physical device validation remain open.

## Local push simulator

The mobile app verifies the local session before opening its queue. It can register a synthetic device ID, simulate a delivery with a replayable operation ID, and revoke that device. The local API isolates mock devices by verified tenant and actor, rejects real push tokens, limits its transaction-backed registry and rejects production startup. The simulator does not display an OS notification or contact Firebase, APNs or Expo. The mock receipt state survives recreation when the same transactional store is reused; the default reference still uses an in-memory store. Revoking and re-registering a device preserves receipt IDs. Live device registration, durable provider delivery, consent, provider receipts and native OIDC remain separate engineering and deployment work.

## One-command setup

After generating the project and installing Node and pnpm, run:

```sh
pnpm quickstart
```

The command generates distinct local grants in apps/api/.env (without replacing existing
grants), installs dependencies and starts the API and Expo. Open the file locally to retrieve
the owner or viewer grant. Do not paste either into public configuration or commit the file.
Run pnpm quickstart --prepare-only to generate grants without installing or starting anything.

The mobile UI now reads permissions from the authenticated API, provides a read-only mode,
supports system appearance, uses a strict TypeScript workspace and a recovery boundary, and uses a shared transport with route validation, cancellation,
timeouts and safe error messages. Release builds disallow insecure local HTTP. The template
includes an internal EAS preview configuration, Expo dependency checks, independent transport
tests and a [mobile release checklist](docs/mobile-release.md). The local reference remains
deliberately non-production; physical device testing and real provider integrations are open.
