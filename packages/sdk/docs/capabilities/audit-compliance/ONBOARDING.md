# Onboarding — Audit Compliance

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [M_Auditability_Compliance_Evidence.pdf](../M_Auditability_Compliance_Evidence.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/audit-compliance` in a consumer that has installed the built capabilities package.
5. Check source at [`src/audit-compliance/index.ts`](../../src/audit-compliance/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I Critical actions produce structured audit records. I Audit data has access, integrity, and retention controls. I Evidence can be traced to source systems and collection times. I Access reviews and remediation have owners and deadlines.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
