# Saplings product requirements

Saplings is a reusable TypeScript application-development toolkit for SaaS products: SDK domain capabilities, provider adapters, application and UI packages, quality/security tools, MCP/CLI scaffolding, a runnable Starter, and a developer console. The original 182 SaaS IDs and 41 scanner categories remain catalog contracts, not a completeness metric for all packages.

## Product goals

- Help teams create applications from canonical scaffolds and integrate public package APIs without duplicating infrastructure or business logic.
- Keep tenant isolation, authorization, configuration, provider choice, reliability and observability explicit.
- Provide discoverable, scoped configuration and operational workflows through the Console while leaving runtime ownership and deployment with the host.
- Support independent package consumption and versioning; maintain migration guides, typed contracts and evidence-based release criteria.

## Scope and acceptance

Application-specific business rules, external credentials, production deployment approval and provider conformance remain the host's responsibility. A feature is not production accepted until relevant security, functional, integration, recovery, operational and source-bound release evidence exists.

See [architecture](HLD.md), [current onboarding](GETTING_STARTED.md), [package inventory](technical-specifications/package-inventory.json), [Console tracker](CONSOLE_CAPABILITY_ROADMAP.md), and [readiness assessment](GAPS_AND_IMPROVEMENTS.md).

## Historical v0.3 product baseline

## Goal
A single backend SDK for reusable SaaS and security capabilities, configured in one TypeScript file. Preserve all 182 original SaaS IDs, 41 scanner categories and defender scope; maintain provider portability and tenant-aware contracts.

## In scope
Implementation of reusable domain operations; single feature registry; tenant-scoped data; account lifecycle; billing primitives; notifications; analytics; workflows; data and collaboration; reliability primitives; provider integrations; scanner and defender. No AI fix engine. Application UIs and external control planes are not implemented by the SDK.

## Outcome at the v0.3 snapshot
Every original ID mapped to an operation. 120 local reference, 48 hybrid, 14 provider-required. 38 categories have static/passive paths and two additional configured DNS paths. Security defender enhanced; third-party dependencies and full implementation/validation still required. See exact coverage and release gates. 22 local tests pass; external integrations and production validation remain pending.

## Acceptance criteria for eventual production
Each required operation implements feature semantics with validated inputs, authorization, durable tenant isolation, concurrency correctness, failure behavior, observability and documentation; required external providers have working integration and credentials; security scanner findings have verified preconditions; defender policy validated with representative legitimate/hostile traffic; test and operational release gates pass. This version does not meet all criteria.


## v0.3 release additions

See [provider matrix](PROVIDER_MATRIX.md), [test plan](TEST_PLAN.md), and [release gates](GAPS_AND_IMPROVEMENTS.md) for current implementation, validation and limitations.
