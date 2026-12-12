# Set up Saplings

This guide is for developers working on the monorepo. To consume the published packages without cloning the repository, use the [SDK quickstart](docs/sites/quickstart.mdx) or [package documentation](https://snrakshith.github.io/saplings/).

## 1. Prerequisites

| Tool | Requirement |
| --- | --- |
| Git | Clone and contribute |
| Node.js | Match [.node-version](.node-version) (26.13.1 at the time of writing); the root manifest permits compatible 26.x versions |
| pnpm | 10.11.0, pinned in [package.json](package.json) |
| Docker + Compose v2, OpenSSL | Optional for durable Starter and live container-backed tests |
| Playwright Chromium | Optional for browser verification |
| Native platform tooling | Required for real Android/iOS builds; not needed for the Node SDK |

Use a Node version manager if available. On Windows, WSL2 is recommended for the Bash-based documentation export and shell examples. Ensure Docker is running before integration tests that need containers.

```bash
node --version
npm install --global pnpm@10.11.0
pnpm --version
git --version
```

## 2. Clone and install

```bash
git clone https://github.com/snrakshith/saplings.git
cd saplings
pnpm install --frozen-lockfile
```

Install from the workspace root. The checked-in lockfile is authoritative. If installation fails, check the Node and pnpm versions, registry access and the lockfile; do not regenerate it just to silence an unexpected mismatch. Do not install separate copies of workspace dependencies.

## 3. Build and verify

```bash
pnpm run build:all
pnpm test
pnpm run format:check
pnpm run lint
pnpm run typecheck
pnpm run docs:site:check
```

Use `pnpm run build:platforms` for Harbor and Kingsman, `pnpm run test:platforms` for their focused tests, `pnpm run build:mcp` and `pnpm run test:mcp` for MCP. The full build includes workspace libraries, UI and Console; it does not certify live provider behavior.

For an SDK-only development iteration use `pnpm run build`. See [testing](docs/sites/testing.mdx) for test categories and the root manifest for the current scripts.

## 4. Run the local Starter

From the repository root:

```bash
pnpm run dev:starter
```

Keep this terminal running. Open http://localhost:5173/dashboard (web) and use http://127.0.0.1:3000 (API). Local mode uses in-memory data and temporary operator tokens printed in the API terminal. Do not reuse them outside local development.

Start the Console in a second root terminal:

```bash
pnpm run build:console
pnpm run start:console
```

Open http://127.0.0.1:4178 and unlock it with the terminal token. Select **Saplings Starter → Local workspace**. The console discovers the local project; if a custom API port is used, configure the Console's `SAPLINGS_STARTER_PORT`. Console drafts persist in SQLite; local application records need not survive process restart.

See [Starter](platforms/podium/templates/starter/README.md) and [Console](platforms/podium/README.md) for walkthroughs, config paths and operator workflows.

## 5. Run the durable Starter

Use this profile to exercise real persistence and Kingsman sign-in locally. Install Docker Compose v2 and OpenSSL, then from the repository root:

```bash
cd starter
pnpm stack:prepare
pnpm stack:up
```

Open https://localhost:8443 and trust the generated development certificate only in your local environment. Read the local account details in `.starter/accounts.json`; never commit that file or generated secrets. Sign in and queue a report; restart the API or worker to check persistence. If port 5432 is occupied, set `STARTER_DB_PORT` in `.starter/compose.env`.

Optional: use `pnpm stack:up --providers --observability` to add local S3, email and telemetry fixtures. Mailpit runs on http://127.0.0.1:8025 and Grafana on http://127.0.0.1:3300. Follow the [Starter durable setup](starter/README.md#run-the-durable-stack) to connect the Console via HTTPS and configure application operator tokens.

Stop the stack with `pnpm stack:down` (or `pnpm stack:down --providers --observability` when those overlays are enabled). This preserves data. Do not remove volumes unless you intentionally want to delete local records.

## 6. Configure the applications

| Configuration | Owner |
| --- | --- |
| `sapling.config.ts` | Root quality configuration |
| `starter/backend/src/config/project.ts` | Starter project and tenant identifiers |
| `starter/backend/src/config/sapling.ts` | Application SDK configuration |
| `starter/backend/src/config/kingsman.ts` | Realm and OIDC settings |
| `starter/backend/src/config/harbor.ts` | Gateway routes and upstream policy |
| `starter/.env.example` | Durable environment contract |
| `starter/.starter/` | Generated local-only secrets and Compose settings |
| `platforms/podium/README.md` | Console port, token, SQLite and service target settings |

Use secret references and environment-specific credentials, not committed secrets. For AWS and Cashfree, follow the provider sections in [Starter](platforms/podium/templates/starter/README.md) and [SDK providers](docs/sites/sdk/providers.mdx). Run external integrations only with authorized sandbox resources first.

## 7. Use MCP and the CLI

From the root, after `pnpm run build`:

```bash
node packages/cli/dist/index.js --help
pnpm run doctor
pnpm run quality list
node packages/cli/dist/index.js mcp
```

The last command starts a stdio MCP server; it is not an HTTP web page. Configure your MCP client with the absolute path as described in [MCP](packages/mcp/README.md). Start with discovery and scaffold previews, then review any generated files before materialization.

## 8. Run browser and integration checks

```bash
pnpm exec playwright install chromium
pnpm run verify:starter
pnpm exec vitest run --config vitest.config.mts tests/docs-examples.test.mjs
pnpm run test:coverage
```

Run `pnpm run test:integration` with the required PostgreSQL/Valkey configuration documented in [testing](docs/sites/testing.mdx). Keep live credentials isolated; provider tests are separate. On Linux install browser system dependencies as required by Playwright.

## 9. Preview the documentation site

From the root:

```bash
pnpm run docs:site:sync
pnpm run docs:site:check
pnpm run build:all
preview="$(mktemp -d)/site"
node scripts/prepare-docs-site.mjs "$preview"
cd "$preview"
npx --yes mint@4.3.76 dev
```

Open the URL printed by Mintlify. The staged site contains generated package declaration pages; edit source files in the checkout, then prepare a fresh preview. From that directory, run `npx --yes mint@4.3.76 broken-links` to validate links. To reproduce GitHub Pages including Storybooks, return to the root and use:

```bash
bash scripts/build-docs-pages.sh /saplings "$(mktemp -d)/site"
```

Edit package README files, not their generated MDX counterparts. Site navigation is in `docs/sites/docs.json`. See [documentation ownership](docs/sites/README.md).

## 10. Troubleshooting

| Symptom | Action |
| --- | --- |
| Unsupported engine | Match .node-version and packageManager in package.json |
| Missing dist or package exports | Run the relevant build or build:all from the root |
| API/web port occupied | Stop the conflicting process or adjust supported ports and origins together |
| Console cannot discover Starter | Verify the API is running locally and Console target settings match |
| HTTPS development certificate warning | Trust the generated local certificate; never disable TLS verification globally |
| Database connection refused | Check Docker, Compose status and configured database port |
| Browser binary missing | Install the workspace-pinned Playwright Chromium |
| Documentation sync check fails | Regenerate package pages, inspect and commit both source and mirror |
| Provider or release checks fail | Inspect prerequisites and sandbox settings; never substitute invented evidence |

## 11. Prepare a contribution

Run the checks in step 3, relevant integration tests, and the documentation checks. Review the Git diff for credentials, generated local files and unintended lockfile changes. Open a focused PR against main. Use the [Changesets guide](.changeset/README.md) when publishing package changes.

For actual deployments, follow [deployment](docs/sites/sdk/deployment.mdx), [security](docs/sites/sdk/security.mdx) and [release blockers](docs/technical-specifications/RELEASE_BLOCKERS.md). A successful local setup is not a production approval.
