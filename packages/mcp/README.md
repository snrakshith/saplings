# @saplings/mcp

Read-only, local-first Model Context Protocol integration for the Saplings application development kit.

## Development

Run from the monorepo root:

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run test:mcp
node packages/mcp/dist/bin.js --stdio
```

For a local HTTP client, run `node packages/mcp/dist/bin.js --http 3847` and connect to `http://127.0.0.1:3847/mcp`.

## Client configuration

Use a stdio MCP server entry with command `node` and arguments pointing to the absolute path of `packages/mcp/dist/bin.js` and `--stdio`. For HTTP, use the loopback URL above. Client-specific protocol compatibility must be tested.

## Current scope

The package snapshot is built from workspace manifests and exposes exact package versions and export entry points, not full API signatures. Capability search uses the existing canonical catalog and preserves limitations. CLI workflows return commands for human review and never execute them.

The server registers four read-only tools, a package catalog resource and a planning prompt. No workspace changes, shell execution, secret access or cloud deployment are exposed. Remote multi-tenant authorization, full API contracts, verified examples, generators, scanner execution and release evidence are pending.

## Release gate

Regenerate and commit the root pnpm lockfile, pass frozen installation, build, Vitest, formatting, source scan and npm packaging before publishing. No remote exposure or production readiness claim is made.
