# mobile-saas

Bare React Native Community CLI starter for Android and iOS. No Expo runtime, modules,
configuration or build service. Includes 27 example routes, native navigation, secure storage,
offline task capture, mock push and mock subscriptions.

## One-command setup

Generate using the Saplings CLI:

```sh
sapling create --template mobile-saas --path ./my-app --name my-app --confirm
cd my-app
pnpm quickstart
```

Quickstart creates private local grants, generates native Android and iOS projects using
Community CLI 20.0.0 / React Native 0.88.1, applies original launcher icons, installs dependencies
and starts Metro and the local API. Run with --install-only to stop before starting services.
Run with --prepare-only to generate grants without installing or generating native files.
The generated native directories are not overwritten on rerun. Commit them and the lockfile.

For Android, install the SDK and JDK supported by the generated RN project. Start the emulator,
run adb reverse tcp:3000 tcp:3000 and adb reverse tcp:8081 tcp:8081, then
pnpm --filter './apps/mobile' android. For iOS use macOS and Xcode, install Ruby dependencies
with bundle install from apps/mobile, then bundle exec pod install from apps/mobile/ios and
pnpm --filter './apps/mobile' ios from the root.

Retrieve local owner/viewer grants from apps/api/.env; never commit them.
Release builds refuse demo sign-in. Replace src/config.ts and implement verified native
OIDC and a durable production backend before shipping.

See [release and acceptance gates](docs/mobile-release.md). Run pnpm test and pnpm build
for regression tests and JS bundle generation. Native build and device validation are separate.

Native CI checks Android and iOS builds. The Maestro guest smoke flow is in maestro/welcome.yaml.

The local API now uses the Saplings SQLite adapter and persists records under apps/api/.data.
This directory is ignored by Git. Delete it only when deliberately resetting local demo data.
Production PostgreSQL and verified native authentication are separate qualification requirements.
