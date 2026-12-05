# Golden-path developer quickstart (Batch 12)

This procedure uses a local deterministic fixture. It does not deploy live infrastructure, execute generated commands, or authenticate to a real runtime.

## From a clean checkout

Use the repository-pinned pnpm version, Node.js 22+ and the existing workspace build instructions.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build:all
SAPLINGS_CONSOLE_MOCK_APPLICATIONS=1 pnpm start:console
```

Open the loopback URL displayed by the Console and enter the generated local Console token. Never put credentials into release plans, URLs or telemetry.

1. Create a project and tenant using the existing project onboarding screen.
2. Register a team through the developer-team API (or existing team workspace if available). A team owner or administrator is required.
3. In Capability catalog → Starter / MCP profiles, register an exact reviewed release whose application name and owner team match the intended application. Publish it using a different authorized operator. Publishing is not deployment.
4. In Golden-path application wizard, create the application, bind the tenant and published release, review the digest, and confirm ready.
5. Select an allowed environment and start the operation. An administrator advances review, provision, deploy and connect; each completed stage is retained. Retry a recoverable stage using the same operation. A permanent failure requires review of its recovery code.
6. Verify the connection is explicitly marked **mock**, with current authenticated fixture evidence tied to the application, release, tenant and environment. Five minutes without fresh evidence changes health to unknown. A successful deployment alone does not imply health.
7. Use the handoff commands and README paths from the immutable reviewed release. Review commands before running them on your development machine. Inspect direct manifest dependencies and stage metrics. Deep links preserve the exact scope.

For a real environment, leave the mock flag unset. Supply a trusted host driver through the existing Console application driver interface. Its connect result must contain authenticated scope-bound evidence; its provider must honor stable idempotency keys and definitive reconciliation semantics. No live provider is included by this batch.

## Targeted verification

```sh
pnpm exec vitest run --config vitest.config.mts tests/console-batch-12.test.mjs
pnpm build:console
node --test console/test/golden-path-recovery.mjs
node console/test/golden-path-browser.mjs
```

If Playwright Chromium is not installed, install it using the repository's existing browser-test setup. The browser script uses a loopback server and deterministic mock driver. It tests keyboard-driven creation, binding, review, deployment, connection, handoff and deep link navigation.

### Reproducible local mock walkthrough

The browser runner provisions its own isolated project, team, tenant and independently published source-backed release, starts a loopback Console and exercises the actual UI. After the build, `node console/test/golden-path-browser.mjs` is the shortest reproducible walkthrough. For a manual team registration, send `POST /api/projects/<project>/developer-teams` with `{"id":"platform","name":"Platform"}` and your Console bearer token; never commit that token. Use a separately configured editor and operator for independent release registration/publishing. Do not bypass approval to make a demo pass.
