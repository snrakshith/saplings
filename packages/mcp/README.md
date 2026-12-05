# @saplings/mcp

Local-first Model Context Protocol server for Saplings developer workflows, with bounded discovery and safe generator previews.

## Run

```bash
npm install --save-dev @saplings/cli
npx sapling mcp
```

Configure your MCP client to execute `sapling mcp` over stdio (after installing the CLI version containing this feature). For a repository checkout, run `pnpm run build` and use `node packages/cli/dist/index.js mcp`. Stdout is reserved for JSON-RPC; diagnostics use stderr. By default, no file writes, shell commands, deployments, or arbitrary filesystem reads are performed.

## Client configuration

For MCP clients that accept the common stdio server configuration, use:

```json
{
  "mcpServers": {
    "saplings": {
      "command": "node",
      "args": ["/absolute/path/to/saplings/packages/cli/dist/index.js", "mcp"]
    }
  }
}
```

Build the checkout first and replace the path. For clients with a different configuration schema, use the equivalent command and argument array. For VS Code, the top-level configuration key is `servers` rather than `mcpServers`. Client-specific live interoperability still needs validation. No npm publication has been performed by this PR.

## Capabilities

The server uses the real Saplings catalog and a build-time snapshot of published package manifests and README guides. Tool calls provide package discovery, capability search, examples, safe application/component/API/test/CI previews, compatibility comparison and readiness evidence guidance. Resource URIs `saplings://packages`, `saplings://package/%40saplings%2Fclient (example)` and `saplings://catalog` expose bundled reference data. Prompts guide SaaS architecture and security review. The build also embeds allowlisted Kingsman and Harbor example configuration, the package-owned infrastructure assets from @saplings/infra, quality configuration and the shared local observability example. Use `generate_observability` to preview the canonical Compose stack, dashboards, rule and SLO guide without executing commands. The billing and project-analysis tools return reference contracts and evidence requirements. Examples are documentation, not certification.

## MCP-first application creation

Call `list_scaffolds` to discover available profiles and their exact-version Saplings package requirements. Call `create_application` with a validated app name and profile `react`, `node`, or `project-management`. The former `scaffold_project_management` tool is a compatibility alias for the same project-management plan. All application source comes from the canonical repository `starter/scaffolds` library, embedded at build time; generators compose manifests and evidence rather than maintain duplicate source strings. Scoped snapshots without the required assets and packages cannot generate that profile.

The durable Starter is an integration reference and CI fixture, not a production app copied into every scaffold. Canonical checkout configuration examples live in `templates/starter/examples/`; generated reference bundle paths remain self-contained. Compose optional `references` (`observability`, `quality`, `platform`, `aws`, `kubernetes`, `helm`) into the same `create_application` preview; `list_scaffolds` reports which are available. The existing individual tools consume the same canonical assets. These references do not activate providers or deploy resources.

## Materialize a reviewed preview

Save the generated plan JSON to a file, review every file and command, then explicitly run:

```bash
sapling mcp apply plan.json ./new-app --confirm
```

The CLI requires a new destination directory with a canonical existing parent, validates all paths and size limits before writing, refuses overwrites and never executes the proposed commands. MCP tool calls cannot invoke this operation. Use a trusted parent directory; if a filesystem write fails, partial output may remain for inspection and manual cleanup.

## Opt-in local source scanning

Launch `sapling mcp --scan-root /absolute/path/to/project` to enable the real Saplings source scanner for that one host-selected project. This is stdio-only, requires a project manifest, accepts no tool-supplied paths or URLs, and returns bounded findings without source excerpts or filenames. Scan only a trusted checkout you are authorized to inspect; this is not a filesystem sandbox. Regex findings require review and do not establish security. Concurrent scan calls are rejected.

## HTTP

Run `sapling mcp --http` with `SAPLINGS_MCP_TOKEN` set to a random secret of at least 32 characters and optionally `SAPLINGS_MCP_PORT` (default 8765). The HTTP transport is loopback-only at `/mcp` and requires the bearer token; no browser origins are allowed; use the exact host 127.0.0.1. Do not expose it on a public interface. Remote operation requires the reviewed gateway authorization adapter and production configuration.

## Official Express transport

Run `sapling mcp --http-sdk` with the same random local bearer credential and port settings. The official MCP server, Node and Express adapters serve the canonical tool registry. The SDK path is loopback-only and does not expose host-selected scan callbacks. Both HTTP flags select the same official SDK transport.

The exact-version contract tool indexes bounded, compiled declaration files from each package. Use `get_package_declaration` with a listed path to follow internal re-exports. External dependency declarations are not embedded, and the contract reports whether the snapshot is incomplete. The generated Node starter has an executable smoke-test regression; README examples are still not individually certified. The AWS generator previews the checked-in OpenTofu root without provisioning.

## Host-approved quality checks and extensions

Run `sapling mcp --quality-bundle ./dist 1024` to enable the existing frontend gzip bundle quality engine for a trusted build directory and a 1024 KiB budget. The MCP tool accepts no path or threshold arguments, returns only status and metrics, and rejects concurrent calls. The preflight bounds file count and size; do not use a directory concurrently modified by an untrusted process.

Trusted local hosts may supply organization template previews or explicit plugin callbacks through `McpOptions`. Use the existing Saplings plugin registry to enforce invocation permissions and revocation inside callbacks. No dynamic loading, installation, or untrusted plugin sandbox is provided.

## Gateway authorization reference

`createKingsmanAuthorizer` adapts Kingsman's access-token verifier with a required audience, `saplings:mcp` scope and explicit tenant allowlist. `createAuthorizedHttpApp` constructs a request-specific server from a host-selected snapshot using only the verified principal. Bind to loopback behind a reviewed Harbor/TLS deployment. To advertise a Kingsman issuer to OAuth clients, supply public HTTPS URLs:
```ts
const app = createAuthorizedHttpApp({
  authorize: createKingsmanAuthorizer(identity, audience, allowedTenants),
  snapshotFor: selectTenantSnapshot,
  discovery: {
    resourceUrl: 'https://gateway.example/mcp',
    issuerUrl: 'https://identity.example/realms/developers',
  },
});
```
Route both `/mcp` and `/.well-known/oauth-protected-resource/mcp` through Harbor. The bearer challenge links to the RFC 9728 metadata document. Set the resource and issuer from trusted deployment configuration. The issuer handles authorization-server discovery and token issuance. Tenant snapshots may contain only packages visible to that tenant.

## Compatibility and limits

Both stdio and HTTP use the official MCP TypeScript SDK v2. The SDK owns framing, negotiation, request dispatch and protocol errors. `--http-sdk` remains an alias for `--http`; there is no custom JSON-RPC server. The old `createSession` testing API is removed; consumers should use an official SDK client. Generated output remains preview-only; review code and provider-specific release evidence before applying.

## Project management SaaS reference workflow

Start with the `project_management_saas` prompt and `create_application` with profile `project-management`. The preview contains a React dashboard connected to a Node API, SDK-backed project and trial operations, audit history, local in-app notifications, tenant and RBAC fixture tests, exact-version capability evidence and an integration checklist. Use `generate_form` alongside the grid and dashboard tools. Review and explicitly materialize the plan. The local API verifies host-supplied development credentials, not a production Kingsman login. The profile includes an explicit host-wired Kingsman authorization and PostgreSQL/Drizzle runtime factory. Live identity setup, provider billing, TLS ingress and AWS deployment remain integration work, not automatic or production-ready.

The quality pipeline includes a Chromium smoke test of the actual materialized project-management profile, with development credentials and local SDK operations. This is not evidence for live providers or production deployment.

The domain folders under `src/tools/` separate discovery, scaffolding, frontend, backend, security, testing, infrastructure and quality. Resources, prompts, validation, authorization, telemetry and transports have independent modules. Tool telemetry emits names, durations and outcomes only through a trusted host callback. SDK client regression tests live under `packages/mcp/tests`.

## Adapter expansion discovery

Use list_adapters and search_adapters to inspect the 25-provider expansion catalog. Each entry
states its implemented scope and whether live provider validation exists. Planned entries do
not advertise imports. get_adapter_contract returns the exact available package version,
import path and declaration file list. Use get_package_declaration for the actual declarations.
The host-selected snapshot controls package visibility; implemented adapter entries without
visible exported packages are omitted. Discovery does not configure credentials, invoke
providers or establish production readiness.

Adapter setup previews: configure_adapter accepts only an adapter ID and returns a typed
factory/constructor wrapper, exact package version, host dependency names and required binding
names. It never accepts secrets or invokes a provider. recommend_adapter_stack accepts aws,
portable or managed profiles and returns only visible implemented expansion entries, with
unavailable entries explicitly reported. Review actual scopes; the preview is not a complete
production configuration or installation. The host supplies credentials, SDK clients, policy,
provider infrastructure and acceptance evidence.

## Integrate with an agent safely

1. Start with the stdio configuration above and use discovery before requesting a scaffold. Choose a profile, inspect the preview and check its dependencies and environment assumptions.
2. Materialize only to an approved workspace using the documented opt-in mechanism. Do not grant broad filesystem or shell permissions for simple discovery.
3. For HTTP transport bind to an explicitly controlled interface, configure authentication and origin policies and keep client credentials out of prompts and logs.
4. Verify package/resource discovery, preview determinism, invalid inputs, denied paths, and the client's actual stdio or HTTP interoperability. Generated applications still require build, tests and deployment review.

## Hands-on tutorials

- [MCP application tutorial](https://snrakshith.github.io/saplings/guides/mcp-application/)

## SaaS expansion planning

Use `list_expansion_candidates` for proposed domain boundaries and `plan_saas_expansion` with a profile such as `b2b-saas` or `ai-saas` for dependency-ordered scope. These previews are not runnable templates or installable packages. Use `list_scaffolds` for executable profiles.

## Category templates

Use `list_category_templates` and `create_category_application` (name and category) to preview a category composition from the root `templates/manifest.json`. The generated application includes category-specific implementation and tests in a pnpm monorepo. Mobile includes an Expo native shell. External providers, native builds and production qualification remain open.

## Generate category monorepos

Run `sapling templates list` and `sapling create --template internal-enterprise-tools --path ./acme --name acme --confirm`. MCP `create_category_application` and console previews use the same source-backed generator. Review the result before installing or running it; existing destination directories are rejected. No provider deployment is performed.

## Mature category foundation

Web category generation now defaults to `templates/starter/`, including its authenticated React/Express runtime, durable PostgreSQL and provider configuration source. CLI `--foundation local` or MCP `foundation: "local"` selects the lightweight reference. API-as-a-Service now defaults to the mature runtime with a web key administration shell and scoped machine credentials; mobile retains the local API and encrypted offline queue. Opt-in mock subscriptions, checkout and AI are limited to local/staging. The mature generator includes application Helm and AWS OpenTofu references, and all category workspaces include CI checks. No external provider setup or production certification is implied.

## Management-host tool runner

`createConsoleToolRunner(snapshot?)` invokes a bounded allowlist of canonical discovery and application-plan tools with schema validation. It accepts no local execution tools, never applies files, and limits serialized output. The embedding host must authenticate and authorize requests. This is not an autonomous agent.

## Reviewed scaffold installation

`createReviewedScaffoldInstaller(root, runner?)` uses the canonical application generators and validates the exact reviewed SHA-256 digest and application name before creating a new directory under a private, canonical host-configured root. It refuses existing directories, arbitrary tool names and path traversal, and never executes generated commands or installs dependencies. The management host must explicitly authorize installation and keep the root private.

## Reviewed developer guidance

The `prepare_developer_guidance` tool prepares bounded public catalog evidence and an advisory prompt. The console reviews the exact outgoing prompt and uses the selected application's existing authorization and budget only after explicit confirmation. No model-driven shell, filesystem or external mutations are authorized.
