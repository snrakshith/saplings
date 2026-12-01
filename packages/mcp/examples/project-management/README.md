# Project management SaaS agent workflow

Use the official SDK client with the shipped CLI, or the authenticated loopback HTTP endpoint.

1. Request prompt `project_management_saas` with your application goal.
2. Call `list_packages`, `search_capabilities`, `get_package_contract` and `get_package_declaration`.
3. Call `list_scaffolds`, then `create_application` with name `team-projects` and profile `project-management`. Review the preview and capability evidence.
4. Call `generate_form`, `generate_data_grid`, `generate_dashboard`, `configure_auth`, `configure_billing` and `configure_gateway`.
5. Generate unit/E2E tests, quality configuration, pipeline and AWS/Helm/Kubernetes previews.
6. Explicitly materialize reviewed files with the CLI. Never apply infrastructure or execute commands from a tool response automatically.
7. Configure durable tenant storage, verified identity, resource authorization, provider webhooks, notification workers and audit retention.
8. Run local smoke, Vitest, Playwright, dependency/security scans and infrastructure validation. Record missing provider and deployment evidence as blockers.

This is an executable-development workflow and reference scaffold, not a complete production SaaS.

The generated reference now includes a connected frontend and loopback backend. Set the two distinct random development token environment variables described in the generated README. The fixture has separate tenants and role permissions; it does not run in production or process payments.
