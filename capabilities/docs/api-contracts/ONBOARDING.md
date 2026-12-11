# Onboarding — Api Contracts

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [D_API_Contract_Governance.pdf](../D_API_Contract_Governance.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/api-contracts` in a consumer that has installed the built capabilities package.
5. Check source at [`src/api-contracts/index.ts`](../../src/api-contracts/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I New APIs meet documented conventions and are discoverable. I Compatibility checks run automatically in CI. I Deprecation and sunset procedures are repeatable. I Generated SDKs map consistently to approved API schemas.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
