# Onboarding — Ai Governance

## Prerequisites
- Node.js 22+ and npm 10+ recommended.
- TypeScript is configured at the capabilities package root.
- No infrastructure credentials or test framework required for this starter.

## First steps
1. From `capabilities/`, run `npm install`.
2. Run `npm run build` to compile all capability modules.
3. Read [R_AI_Model_Governance.pdf](../R_AI_Model_Governance.pdf) and [HLD](HLD.md) / [LLD](LLD.md).
4. Import exports from `@saplings/capabilities/ai-governance` in a consumer that has installed the built capabilities package.
5. Check source at [`src/ai-governance/index.ts`](../../src/ai-governance/index.ts) for the actual exported interfaces.

## Development workflow
- Extend the typed contract with backwards compatibility in mind.
- Preserve tenant/actor boundary validation and documented failure modes.
- Keep domain business rules outside shared mechanics.
- Add required infrastructure using explicit adapters rather than coupling this package to a single vendor.
- Update HLD, LLD and the gaps document together with the code.

## Source acceptance expectations
I AI features have versioned prompts, models, and evaluations. I Costs and latency are attributable to tenants and features. I Retrieval respects source permissions end to end. I Fallbacks preserve policy and privacy constraints. I Model changes have measurable release gates and rollback paths.

## Known limitations
This is a TypeScript **implementation foundation**, not a production-ready distributed platform. No test suites have been added, per request.
