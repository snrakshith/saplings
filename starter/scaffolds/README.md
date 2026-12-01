# Canonical Saplings scaffold library

This is the source of application code consumed by MCP, not another application or npm workspace. The profile manifest declares exact allowlisted assets and required Saplings packages. Build the repository to embed these files in the MCP catalog; package versions are resolved from that snapshot. Source files are copied without changes except the validated application-name marker. Generated manifests, capability evidence and commands are composed by MCP.

Use `list_scaffolds` then `create_application` with profile `react`, `node`, or `project-management`. Review the plan before using the explicit CLI apply operation. The old `scaffold_project_management` tool is an alias. No arbitrary paths, automatic installs or deployment.

The durable Starter at `starter/backend` and `starter/frontend` is the integration reference and CI fixture for SDK/provider capabilities, not a second distributable scaffold. Shared configuration references live in `starter/examples/` and are available through MCP's configuration tools. Package guides and Storybook teach specific API/component usage. Keep generated source here, runtime logic in packages, and cross-package behavioral evidence in integration tests. Add or modify profiles here and extend MCP materialization tests (including strict TypeScript and Vite builds for both React profiles); never maintain the same template in generator strings. The Chromium quality job materializes the project-management profile through the official MCP client and exercises its generated UI and API together.

All profiles are development references. Configure trusted authentication, authorization, durable storage, secrets, infrastructure and provider release evidence for real deployments.

The project-management profile includes a host-wired Kingsman authorization adapter and PostgreSQL/Drizzle runtime factory. These reuse the existing packages, do not auto-provision a database or identity service, and require explicit tenant membership and provider callbacks. The local fixture stays separate and refuses production startup.
