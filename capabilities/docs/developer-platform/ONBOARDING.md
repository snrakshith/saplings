# Onboarding — Developer Platform

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [P_Developer_Experience_Platform_Governance.pdf](../P_Developer_Experience_Platform_Governance.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/developer-platform` in a consumer that has installed the built capabilities package.
5. Check source at [`src/developer-platform/index.ts`](../../src/developer-platform/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I A new service can be scaffolded with secure defaults quickly. I Ownership, dependencies, runbooks, and telemetry are discoverable. I Platform SDK and template versions have support policies. I Golden-path exceptions are explicit and reviewable.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
