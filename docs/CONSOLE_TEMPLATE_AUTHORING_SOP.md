# Template authoring SOP — Console IDP

1. Choose the existing canonical MCP scaffold or category foundation. Edit the source under templates or the existing MCP generator, not generated copies in Console.
2. Keep the template ID stable; assign a new semantic version for a changed source. Review package compatibility, transitive references, configuration placeholders and licenses. Never embed secrets, credentials or personal data.
3. Generate in the Console capability catalog using a synthetic app name. Inspect every file, dependency and suggested command; validate paths, build and tests in a disposable environment. Do not execute unreviewed commands.
4. Record the exact generation plan SHA-256 and register a project software release draft with the version, profile and owner. Review the source archive separately: its SHA-256 covers the TAR bytes, not the plan JSON. Verify the archive digest before extracting and reject unsafe paths.
5. A separately authorized reviewer checks the plan digest, compatibility, security, reproducible generation and acceptance evidence. Publish the reviewed revision only; publication is metadata registration, not a deployment.
6. Keep old published versions immutable; use a new version for changes and archive superseded versions only after migration guidance and consumer review. Never rewrite published history.
7. Record independent test results and browser download evidence in the canonical engineering checklist. Live/provider verification is separate; never waive release gates.

## Rollback
Select the previously reviewed compatible release version; verify its archive digest and use the normal application deployment review. Do not overwrite an existing host directory or run commands automatically.
