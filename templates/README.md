# Saplings application templates

The canonical mature application lives in [starter/](starter/README.md). It owns the React UI, Express API, Kingsman session, Harbor, PostgreSQL, worker, provider, observability, Remote Config and Miner reference runtime. Category templates add their own domain logic and tests, not copies of the starter.

## Generate an application

```bash
sapling templates list
sapling create --template b2b-saas --name acme --path ./acme --confirm
```

The eight web categories default to the mature starter foundation. Generate the original bounded reference with `--foundation local`. API-as-a-service and native mobile retain their local reference because they need distinct machine and mobile authentication contracts. All generators use the same category source and monorepo layout. MCP accepts the optional `foundation` argument; the Developer Console previews the default. The starter source manifest deliberately excludes local credentials and compiled artifacts.

The starter-backed app adds a signed-in Application page and category API using the same SDK, session and datastore. It includes Docker Compose, migration, worker, provider and observability source. Local mode uses demo credentials; durable mode requires configured infrastructure and provider verification. Live payments, AI, production identity, native device builds and product-specific workflows still require application-level acceptance.

The legacy repository path `starter/` is a compatibility link to `templates/starter/`; use the canonical lowercase directory for new development and documentation.

The generated mature app's `pnpm test` runs the category domain tests and the starter category API security/replay regression. The repository also builds a representative generated web app using its installed checkout dependencies. Clean installation from a registry and a deployment of the generated app remain separate acceptance gates.
