# @saplings/security

Apply runtime request policies and collect local source scan evidence for your own application.

## Install

```bash
npm install --save-dev @saplings/security
```

## Quick start

```ts
import { generateSarif, runScan } from '@saplings/security';

const report = await runScan({ root: './src' });
console.log(JSON.stringify(generateSarif(report), null, 2));
console.error('Not executed:', report.notExecutedScannerIds);
```

## API and integration

- `runScan(options?)` returns findings plus execution and coverage metadata. Preserve JSON when you need complete coverage details. Use `generateSarif(report)` for SARIF consumers.
- `Defender` provides runtime policy middleware for server applications. Configure alerts, rate state, and trusted request context for your infrastructure.
- Review scanner results and unexecuted checks as part of your verification process.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/SECURITY_DESIGN.md) for configuration and operational details.

## Use scanning and runtime defense together

1. Run source scanning in CI on an authorized repository and retain the JSON report along with SARIF. Examine notExecutedScannerIds before interpreting a clean report.
2. Configure Defender in the server with trusted request metadata, distributed enforcement where needed and appropriate alert sinks. Request defense complements rather than replaces resource authorization.
3. Triage findings by verified evidence, record suppressions with rationale, and test malicious and legitimate traffic against staging. Run independent dependency, container and dynamic security checks.
4. Validate bounded parsing, missing credentials, invalid signatures, tenant crossing and configured scanner coverage. Never use a zero-finding report as proof of security.

## Security primitives

The root now exports bcrypt, cors, jwt, helmet and DOMPurify; dedicated subpaths retain the previous platform conditions (DOMPurify is browser-compatible). The Node-only aggregate is `@saplings/security/primitives`. See [primitive provenance](./docs/primitives/UPSTREAM.md) and [licenses](./LICENSE).
