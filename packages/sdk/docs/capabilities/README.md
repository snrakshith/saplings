# Cross-cutting SDK capabilities (A–R)

The 18 A–R capability modules now belong to `@saplings/sdk`. There is no separate installation or compatibility package.

Build from the repository root with `pnpm run build`; use the SDK domain subpaths in [the capability map](CAPABILITY-MAP.md). See [consolidation status](CONSOLIDATION.md) for the current API and maturity boundaries.

The original architecture briefs and domain HLD, LLD, onboarding and gap documents are preserved in this directory as design references. Their historical examples may describe the original prototype API; the SDK exports and current consolidation status take precedence. Original README preserved in [source notes](SOURCE-README.md).

Stateful services require verified tenant/actor context, appropriate host authorization and durable provider validation. A moved starter implementation is not production qualification.
