# Onboarding — Control Plane

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [N_Platform_Operations_Control_Plane.pdf](../N_Platform_Operations_Control_Plane.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/control-plane` in a consumer that has installed the built capabilities package.
5. Check source at [`src/control-plane/index.ts`](../../src/control-plane/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I Resources can be provisioned and recovered through repeatable workflows. I Desired and observed state drift is detected and reconciled. I Control-plane outages have bounded impact on data-plane traffic. I Maintenance and upgrades include safety checks and rollback planning.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
