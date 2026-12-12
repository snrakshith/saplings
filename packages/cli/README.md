# @saplings/cli

One `sapling` command for the Saplings catalog, local source scan reports, SDK readiness guidance, and frontend and backend quality suites. Use Node.js 26.13.1 or newer in the Node.js 26 line.

## Install

```bash
npm install --save-dev @saplings/cli
npm exec -- sapling --help
```

## Commands

| Command | What it does |
| --- | --- |
| `sapling init --path sapling.config.mjs` | Creates a quality starter config without overwriting an existing file. |
| `sapling catalog` | Prints feature and scanner catalogs as JSON. |
| `sapling doctor` | Prints SDK readiness guidance and the catalog coverage summary. |
| `sapling scan --path ./src --format sarif` | Writes a SARIF report for files in your project. The default format is JSON. |
| `sapling quality list` | Lists backend and frontend suite IDs. |
| `sapling quality doctor` | Checks for browsers and optional external engines. |
| `sapling quality run --config sapling.config.ts --profile pr` | Runs the configured PR suites. |
| `sapling quality report --file <report.json>` | Prints a report saved by a run. |
| `sapling quality legacy run --config <file>` | Runs a legacy backend quality config. |

Scan exits `2` for high or critical findings. With `--require-all` it exits `3` if coverage is incomplete. Quality runs exit `1` when a suite fails or is skipped and `2` for usage or configuration errors. A successful `--dry-run` writes a selection report with execution disabled.

## Try a quality profile

Create `sapling.config.mjs` in your project.

```js
export default {
  name: 'my-web-app',
  environment: 'local',
  frontend: {
    baseUrl: 'http://127.0.0.1:5173',
    routes: ['/'],
    browsers: ['chromium'],
  },
  profiles: { pr: ['frontend:accessibility'] },
};
```

Preview the selected suites, then start your web server on port 5173 and run them.

```bash
npm exec -- sapling quality run --config sapling.config.mjs --profile pr --dry-run
npm exec playwright@1.56.1 -- install chromium
npm exec -- sapling quality run --config sapling.config.mjs --profile pr
```

Each run writes JSON, HTML, and JUnit outputs in `quality-results/` by default. Set `outputDir` to place artifacts elsewhere. Use `--suite` to select explicit suite IDs and `--scope frontend, backend, or fullstack` to filter selection. Install the engines required by the suites you run.

## Migration

Install `@saplings/cli` in place of `@saplings/quality-cli`. Replace `sapling-quality <args>` with `sapling quality <args>` and replace `sapling-quality-legacy <args>` with `sapling quality legacy <args>`. The repository's `pnpm run quality <args>` script uses the unified CLI.

See the [quality integration guide](https://github.com/snrakshith/saplings/blob/main/docs/QUALITY_INTEGRATION.md) for profile examples and CI configuration.

## Scaffold a local service

Run `sapling create --path ./my-app --name my-app` to generate a dependency-free Node HTTP service, health endpoint and executable smoke test. The destination must not already exist. Run `npm test` and `npm start` inside it. This is a minimal local service, not a multi-tenant authenticated starter.

## MCP server

Run `sapling mcp` for local AI tooling or `sapling mcp --http` for authenticated loopback access. To explicitly enable source scanning of one trusted checkout, launch `sapling mcp --scan-root /absolute/path/to/project`. See the @saplings/mcp package guide for security boundaries and client setup.

Save reviewed MCP generator output and use `sapling mcp apply plan.json ./new-app --confirm` to materialize it into a new directory without overwriting files or executing commands.

## Run a repeatable CI quality profile

1. Initialize config in a new application, review targets and suite IDs, then use quality list and quality doctor to discover prerequisites. Start your authorized local or staging app before execution.
2. Use the PR profile for bounded checks and a separate scheduled profile for slower checks. Preserve JSON/JUnit evidence and treat skipped suites as incomplete verification.
3. For scanning, use a narrow authorized source path and retain coverage metadata; SARIF does not replace the full scan report.
4. Run the MCP command only when configuring an agent client. Review generated scaffold previews and never grant arbitrary execution or deployment authority merely to discover capabilities.

## Preview SaaS expansion scope

Run `sapling expansion list` to see proposed domain candidates, existing package expansion, cross-cutting work and profile plans. Run `sapling expansion plan ai-saas` to resolve dependencies in order. These commands are read-only; they do not install packages, generate runtime scaffolds or establish production readiness.

## Generate category monorepos

Run `sapling templates list` and `sapling create --template internal-enterprise-tools --path ./acme --name acme --confirm`. MCP `create_category_application` and console previews use the same source-backed generator. Review the result before installing or running it; existing destination directories are rejected. No provider deployment is performed.

## Mature category foundation

Web category generation now defaults to `templates/starter/`, including its authenticated React/Express runtime, durable PostgreSQL and provider configuration source. CLI `--foundation local` or MCP `foundation: "local"` selects the lightweight reference. API-as-a-Service now defaults to the mature runtime with a web key administration shell and scoped machine credentials; mobile retains the local API and encrypted offline queue. Opt-in mock subscriptions, checkout and AI are limited to local/staging. The mature generator includes application Helm and AWS OpenTofu references, and all category workspaces include CI checks. No external provider setup or production certification is implied.

## Podium delivery reads

Set host-owned environment variables PODIUM_URL (HTTPS origin, or loopback HTTP for development), PODIUM_TOKEN (existing authorized interactive/read bearer credential), PODIUM_PROJECT, PODIUM_TENANT and PODIUM_ENVIRONMENT. Do not put credentials in command arguments or tool inputs. Run `sapling delivery flow dashboard`, `sapling delivery altair inventory`, or explicitly enable the fixed-scope stdio tools using `sapling mcp --delivery-read flow`. The SDK uses canonical Podium read routes, denies redirects and writes, caps response size and applies a timeout. MCP arguments cannot change scope. Server authorization is authoritative; machine/emergency grants remain denied. The host must have permission to expose returned scope data to its MCP client. No provider changes or authorization bypass.
