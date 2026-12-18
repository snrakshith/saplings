---
'@saplings/utils': minor
'@saplings/security': minor
'@saplings/sdk': minor
'@saplings/quality': minor
'@saplings/cli': patch
---

Consolidate Chance and HTTP errors into Utils, security primitives into Security, and Harbor, Kingsman, and Miner into SDK. Replace retired workspace imports with the new package subpaths and remove the standalone packages. Consolidate the quality contracts, core, backend, frontend, browser runtime and Node diagnostics into Quality, and update CLI consumers. No old package names are published by this workspace.
