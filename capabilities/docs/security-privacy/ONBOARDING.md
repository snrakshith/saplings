# Onboarding — Security Privacy

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [E_Security_Privacy_Engineering.pdf](../E_Security_Privacy_Engineering.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/security-privacy` in a consumer that has installed the built capabilities package.
5. Check source at [`src/security-privacy/index.ts`](../../src/security-privacy/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I Protected operations enforce authorization on the server. I Secrets and cryptographic operations use approved interfaces. I Artifacts have traceable provenance and software inventory. I Data handling follows classification and retention policy. I Security failures have documented fail-closed or controlled-degradation behavior.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
