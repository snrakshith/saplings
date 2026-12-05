# Final 15 engineering follow-up — 2026-12-06

Scope: the fifteen remaining Partial / Needs enhancement items from fd53b4f. Actual code commits: 3cbf5db, f3bf4e1, c61819e, f2143f5, f7213e0, e5e8ee3. No CI workflow modifications or troubleshooting.

## Local evidence

Five tests passed in an isolated directory using Node 22 and the exact repository source and fixture blobs:
```sh
node --experimental-strip-types --test console/fixtures/id-token.test.mjs console/fixtures/host-json.test.mjs
```
- ID-token tests: 3/3; source blob 811e9455470e46fabe78341bdd4fc9df2fd0879e; test blob 336633cb7fb2df2f569a628b64b2985c0e6ae80c.
- Host JSON transport tests: 2/2; source blob 464d1e70afcef0fc69059195a637572b2972f981; test blob 66cc443326615998abd86f06d3fdddad034cadaa.

Full clone failed DNS resolution in the execution environment. pnpm was unavailable. No full typecheck/build, browser tests, SDK integration suite or real-provider acceptance was executed. The OIDC tracker closure represents narrow verifier acceptance, not live identity certification.

## Host configuration and residual scope

- Browser auth startup now requires an explicit OIDC configuration with matching enterprise issuer and a trusted HTTPS JWKS endpoint. Legacy non-OIDC authorization-code clients remain supported outside that startup gate.
- Runtime uses main's SAPLINGS_CONSOLE_TENANT_RUNTIME_TARGETS per-target host bindings and credential environment references. AWS inventory is opt-in via SAPLINGS_CONSOLE_AWS_INVENTORY / SAPLINGS_CONSOLE_AWS_INVENTORY_TOKEN. Endpoints are host-controlled, not browser-supplied. No live credentials or external calls were exercised.
- Compensation: host-registered inverse operations with separate authorization and durable reverse progress; no automatic resource deletion. Concrete managed tenant identity/config inverse drivers are still required.
- AWS: the Console-side broker client and bounded inventory projection exist; the actual AWS discovery broker, cloud credentials, and real acceptance are not supplied here.
- Integration: versioned metadata and allowlisted diagnostic references are not provider credential setup.
- Theme revision history is local and bounded, not a persistent collaborative release service.
- Storage aggregates are bounded snapshots, with explicit partial-result markers; not billing-grade totals.
- Report workflow dispatch is restricted to starter.report; the durable starter registers the handler. No general arbitrary-code execution is introduced.

Tracker: 232 closed, 80 verification pending, 1 partial, 2 needs enhancement, 332 open, 21 external blocked. Three items remain in the original backlog categories.

## PR #77 conflict reconciliation

Retained main's canonical OIDC discovery, key cache, refresh rotation, principal revocation, shared hosting, runtime binding and machine credential lifecycle. Reconciled access-token hash validation into the canonical OIDC verifier, added AWS inventory without replacing the main runtime transport, retained both revenue and machine credential routes, and combined theme/icon revisions. The original isolated ID-token fixture remains historical evidence only; the integrated verifier has not been run here. Existing main tracker rows/history were preserved except the fifteen explicitly updated rows. No CI workflows changed in the resolution.
