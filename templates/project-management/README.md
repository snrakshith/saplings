# project-management

Project creation with estimate and priority.

Generate with `sapling create --template project-management --path ./my-app --name my-app --confirm`. Run `pnpm install`, `pnpm test`, and `pnpm build` in the generated project. Exact SDK versions are substituted by the generator; use released or locally packed SDK packages.

## Local runtime

Set distinct random 32-character or longer `DEMO_OWNER_TOKEN` and `DEMO_VIEWER_TOKEN` environment variables. Run `pnpm dev`. The API binds to loopback port 3000. React UI uses port 5173 and proxies API calls.

## Remaining production work

Assignment, collaboration, live billing and durable deployment; richer reference remains in starter/scaffolds/project-management. The local runtime uses an in-memory SDK store and explicit local grants, rejects production mode, and does not integrate live providers. Replace with verified Kingsman authentication, durable database, distributed controls and deployment evidence.
