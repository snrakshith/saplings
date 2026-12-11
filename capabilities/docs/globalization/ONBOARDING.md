# Onboarding — Globalization

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [A_Internationalization_Localization_Regional_Behavior.pdf](../A_Internationalization_Localization_Regional_Behavior.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/globalization` in a consumer that has installed the built capabilities package.
5. Check source at [`src/globalization/index.ts`](../../src/globalization/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I A product can add a locale without changing domain business logic. I Dates, numbers, and currencies are rendered using explicit locale and time-zone context. I RTL and long translated strings pass automated UI checks. I Fallback behavior is documented and tested. I Regional data handling is enforced independently from display locale.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
