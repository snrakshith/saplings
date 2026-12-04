# mobile-saas

Bare React Native Community CLI application with 27 independent TypeScript screens and a
local-first workspace. The single seed document is apps/mobile/src/data/workspace.json.
Edits persist in on-device AsyncStorage through @saplings/state's serialized document repository.
The bundled seed is immutable. No server is needed for the default experience.

```sh
sapling create --template mobile-saas --path ./my-app --name my-app --confirm
cd my-app
pnpm quickstart --install-only
pnpm --filter './apps/mobile' dev
pnpm --filter './apps/mobile' android
```

For iOS, install Xcode, Ruby dependencies and CocoaPods as described in the native release guide.
Use pnpm --filter './apps/mobile' ios from the root after pod installation. The optional
local API remains available separately; it is not required by the local workspace.
The open-workspace screen is not authentication. Local plan selection and inbox notifications
do not charge money or contact external providers. Do not store real credentials, payment data
or sensitive customer data in the local JSON document. Connect verified identity and a production
backend before using this template for such data.

Run pnpm test for regression tests and pnpm build for JS bundle generation. Native build and
device validation are separate. Changes to Saplings packages require locally packed or published
versions before registry installation.
