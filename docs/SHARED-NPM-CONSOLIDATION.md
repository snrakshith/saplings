# Shared npm library consolidation

Baseline: main at 14e000086a9c6b673de6c125e7163a181f28e998. One PR, two new publishable packages. No existing package is deleted or moved.

## Existing ecosystem audit

- uikit/src/utils/es-toolkit.ts provides an original, partial Lodash-style toolkit; date.ts provides native Date/Intl helpers; id.ts already provides secure Nano ID-style IDs. None is an exhaustive upstream API clone.
- security/src/policy.ts and Defender implement security headers, origin policy, CSRF checks and threat detection. They are policy services, not drop-in Helmet/CORS.
- Kingsman owns identity, credential lifecycle, signing/verification and sessions; Harbor owns gateway policies; middleware owns request authorization, validation and idempotency. Do not change these semantics to match low-level libraries.
- SDK owns SaaS billing and recurring subscription workflows. Decimal and currency arithmetic and RFC 5545 recurrence are independent primitives, not new billing services.
- Chance and http-errors establish the source-vendoring precedent. They remain unchanged.

## Scope and closure tracker

"Imported" means upstream runtime and declaration sources are present, with local exports and regression tests authored. It does NOT mean tests ran, complete npm package parity, production qualification or release approval.

| ID | Reference npm library | Target subpath | Status | Remaining qualification |
| --- | --- | --- | --- | --- |
| U01 | slugify | utils/slugify | Imported | Upstream option/locales suite |
| U02 | currency.js | utils/currency | Imported | Rounding, invalid inputs, bounds and distribution suite |
| U03 | decimal.js | utils/decimal | Imported | Precision, rounding, exponent and configuration suite |
| U04 | marked | utils/marked | Imported | Compile and verify upstream TS source, extensions, async parsing, GFM; separate HTML sanitization |
| U05 | camelcase | utils/camelcase | Imported | Unicode, locale and array parity |
| U06 | rrule | utils/rrule | Imported | RFC 5545 recurrence, EXDATE/RDATE, TZID/DST and bounded expansion |
| U07 | qrcode | utils/qrcode | Imported | Matrix and encoding modes, error correction, PNG/SVG/browser adapters, dependency/license closure |
| U08 | lodash | utils/lodash | Imported | Full runtime and upstream types; standalone per-method paths and full suite not qualified |
| U09 | dayjs | utils/dayjs | Imported | Core plus plugins, locales, timezone/UTC/DST and strict parsing |
| U10 | nanoid | utils/nanoid | Imported | Secure browser/Node, custom random/alphabet, non-secure fixtures; upstream CLI not included |
| S01 | bcryptjs | security-primitives/bcrypt | Imported | Cross-runtime vectors, malformed hashes, cost limits and 72-byte boundary |
| S02 | jsonwebtoken | security-primitives/jwt | Imported | Verify runtime and dependencies; algorithm allowlists, key types, issuer/audience/expiry; never implement new crypto |
| S03 | helmet | security-primitives/helmet | Imported | Verify full middleware set; CSP/HSTS/COOP/COEP/CORP configuration parity |
| S04 | cors | security-primitives/cors | Imported | Origin callbacks, wildcard/credential interactions, Vary and real Express integration |
| S05 | dompurify | security-primitives/dompurify | Imported | Real browser and maintained server DOM XSS corpus, Trusted Types and SVG/MathML |

Current delivery: 15/15 upstream library runtimes imported, 0/15 planned, 0/15 fully qualified. All six previously planned source imports have been added. No production readiness claim. Existing overlapping Saplings APIs must not be deleted or silently switched; migrate only with compatibility tests and a downstream consumer audit.

## Acceptance gates

1. Pin sources and dependency revisions, preserve copyright notices, review security advisories and license obligations.
2. Import actual upstream functionality, not placeholders, and preserve subpath APIs and declarations. Explicitly record CLI, plugin and runtime differences.
3. Keep Node-only imports out of browser entry points; do not use insecure random sources for credentials.
4. Test upstream contract edge cases, browser/Node support, package packing, declaration resolution, and existing Saplings consumers.
5. Run frozen pnpm install, format/lint, build, focused tests, existing tests, and DevSecOps checks. Do not mark complete before evidence is attached.
6. Preserve independently maintained vendored source formatting; the monorepo coverage ratchet measures Saplings-owned code and excludes these vendor implementations only. Upstream suites and package-specific tests remain required. Track upstream releases and security advisories before any publication.

## Iteration 2 — qualification status

- Added all six upstream source libraries; Day.js includes 37 plugins and 143 locale files. Added tests for Markdown, recurrence, QR PNG/SVG, Day.js plugin/timezone/locale, JWT verification and Helmet headers.
- Corrected missing security-primitives lock importer and pinned new runtime dependencies; frozen installation must pass in CI.
- Initial CI failure: ERR_PNPM_OUTDATED_LOCKFILE for security-primitives. SAP Qualification source-preservation guard rejected changes outside sap/ and CodeQL reported pre-existing URL substring sanitization findings in two existing container-provider tests. These checks remain enabled and their resolution is not claimed here.
- Source import is not equivalent to full parity or production qualification. All 15 remain subject to upstream contract tests, browser/Node runtime qualification, package packing and vulnerability/license review.

### CI integration follow-up

- The second run passed frozen dependency installation. Fixed its reported Helmet NodeNext import extension, applied the exact CI formatter diff, and synchronized Mintlify package navigation and both guides.
- Public-registry generated-template qualification remains blocked by the unpublished/unavailable @saplings/uikit package (registry 404). The SAP source preservation and existing CodeQL findings are outside the shared package import scope. No qualification gate was disabled.

## Root exports and direct source layout

Both package roots export all library families (10 utilities, 5 security primitives), with matching declarations. Existing subpaths and platform-specific QRCode/Nano ID resolution are preserved; the security root remains Node-only. All 15 module directories now sit directly under src/; upstream license notices are consolidated into the two package-root LICENSE files, preserving original notices and per-module provenance. Nested CommonJS package boundaries remain required. Added root/subpath identity, structure and declaration regression checks.
