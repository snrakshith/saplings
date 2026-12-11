# Onboarding — Finops

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [O_Cost_Management_Resource_Accounting.pdf](../O_Cost_Management_Resource_Accounting.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/finops` in a consumer that has installed the built capabilities package.
5. Check source at [`src/finops/index.ts`](../../src/finops/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I Most platform spend is attributable or explicitly marked shared/unallocated. I Budget alerts have clear owners and actions. I Reports can be reconciled to source invoices. I Optimization recommendations quantify savings and operational risk.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
