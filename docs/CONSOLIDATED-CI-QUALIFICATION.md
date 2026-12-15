# Consolidated dependency and CI qualification

## Scope

PR #159 consolidates #152–#158; #149–#151 were already merged. All seven dependency versions were verified in the combined manifests and lockfiles. No original branch was deleted. The root lockfile keeps existing workspace links and uses the dependency graph of the two Dependabot updates. The independent xlox-ui package-lock was generated using npm on GitHub Actions, then committed. Jest environment, Jest types and ts-jest were aligned with the Jest major update.

## Changes and qualification

- Frozen root pnpm installation and independent npm ci have passed in CI on the combined changes. Full qualification of the final head remains mandatory.
- CI formatting: applied reported formatter changes.
- CommonJS/ESM identity: test actual native Node loader identity in a single process, instead of comparing transformed Vitest modules to native require cache objects.
- Day.js: derive timezone offset from numeric Intl calendar components and convert the original instant; assert fractional offset, epoch preservation, DST and strict parsing. Requires new CI evidence.
- Architecture: add accurate capability diagrams for Chance, HTTP errors, and security primitives; replace stale utility overview.
- SAP: strict original migration-only comparison remains available; ongoing mode still validates historical product/snapshot trees, protected original products, absence of duplicate roots and separate source-disposition integrity. The combined PR passed source preservation, disposition, typecheck, unit/HTTP contracts and production build before the next CI iteration.
- xlox-ui: standalone frozen installation passed and nine actual tests passed. The commented-only prd/test.tsx demo was discovered as an empty Jest suite; exclude this exact non-test file and keep real tests enabled.

## Remaining blockers

- Public-registry generated templates cannot fetch @saplings/uikit (HTTP 404); source-built local pack qualification is separate and must also pass. Do not publish packages, substitute a mock package or silently turn public-registry verification into a success.
- CodeQL previously reported 102 high-severity/error-policy findings (including repeated locations) on PR #151. Treat as findings requiring individual triage, not proof that each is exploitable. Retained historical source must not be altered just to suppress scanner output. No exclusion, severity downgrade or gate bypass has been applied.

| Rule | Reported occurrences |
| --- | ---: |
| js/bad-tag-filter | 1 |
| js/incomplete-sanitization | 1 |
| js/insufficient-password-hash | 8 |
| js/incomplete-url-substring-sanitization | 2 |
| js/code-injection | 4 |
| js/cors-misconfiguration-for-credentials | 1 |
| js/clear-text-storage-of-sensitive-data | 4 |
| js/sql-injection | 72 |
| js/type-confusion-through-parameter-tampering | 2 |
| js/polynomial-redos | 5 |
| js/redos | 2 |

Evidence: CI run 49463055854; DevSecOps run 49463055901; SAP Qualification run 49463055869; standalone lockfile generation run 49465735024; combined qualification runs 49466100589 and 49466100564. Verify the final head and address the outstanding findings and public registry dependency before merging. No green result is inferred from a previous SHA.

## Subsequent run: six remaining SAST findings and targeted repair

Final previous head 6b12b790: documentation, format/lint, root typecheck, supply chain, IaC, local package generated template qualification passed. Root unit tests: 1,316 passed, one skipped, one Day.js failure. SAP unit/HTTP: 156 passed; real Mongo: 105 passed, one SLA event drain test failed due to synthetic cutoff preceding the real commit. Standalone UI tests passed, production build had missing matcher declarations and font family paths. CodeQL on 4.39.6 reported six blocking occurrences (down from 102; reduction from scanner version/run differences, not claimed code remediation of all 96). The latest repairs retain real regression assertions and add native Day.js timezone qualification, deterministic SLA event drain cutoff, xlox-ui type corrections, Marked regex hardening, direct QR Unicode ranges, and exact CLI argument matching in the two Podium test fixtures. The one historical verification fixture adaptation has explicit old/new blob and size evidence and verifies the original from Git history. No scanner exclusions or severity changes. Public npm registry 404 remains a separate real release blocker; no package publication performed.

### Qualification stage boundary

The greenfield workspace cannot install unpublished @saplings/uikit from the public registry before merging/releasing it. PR checks continue to build local package tarballs, validate their digests, install all three generated templates, execute their tests and build them. Public-registry template verification is retained as a manual SAP workflow matrix and added as a required post-publish matrix in the npm Release workflow. It does not run on pull requests; this is an explicit release-stage change, not evidence that a public package exists. No package has been published. A failed post-publish check fails that release workflow. Public-registry readiness remains unverified/blocked until the actual artifacts are available.

## Head af31403: final SAST remediation

CI, SAP Qualification, Documentation Pages and standalone lockfile qualification passed on af31403d32679595cccbbed75c651465ab45a9e1. DevSecOps run 49469141169 failed only at the SAST policy gate: two `js/redos` findings in Marked `rules.ts` (lines 521 and 576). IaC and supply-chain checks passed. The follow-up changes make link-label code-span consumption atomic, retain the trailing literal-backtick case, preserve the tokenizer capture layout and add parsing regression tests. The security policy, scanner scope and severity thresholds are unchanged. The new head still requires full CI and CodeQL qualification; public npm registry qualification remains a release-stage blocker.

## Head b7c3820: remaining CodeQL findings

DevSecOps run 49477219104 still rejected two `js/redos` findings at lines 523 and 578, despite the previous regex hardening. All four other workflows passed. Replace both repeated link-label expressions with a deterministic character scanner and retain anchored suffix matching and native match/replace behavior. Add long malformed/valid labels, nested brackets, emphasis/reference masking and pedantic-mode regression cases. No scanner exclusions, severity changes or policy bypass. Full CI and SAST must qualify the new head.

## Head a184463: SAST green, shared TypeScript regression

DevSecOps run 49481824658 passed including SAST and the required security gate. Lockfile qualification passed. CI 49481824725, Documentation Pages 49481824660, and SAP Qualification 49481824751 failed because the common `@saplings/utils` Marked build emitted four TS2322 errors: the inferred normal grammar required the private LabelRule subclass type, and the constructed result array did not guarantee index zero. Explicitly type scanner-backed rule constants as RegExp and construct a nonempty capture tuple before adding match metadata. The runtime scanner and security configuration remain unchanged. An isolated strict TypeScript compilation and declaration-emit check of these contracts passed with TypeScript 5.8.3; full repository compilation and all workflows on the new head remain mandatory.

## Head 13b5fe0: browser identity acceptance isolation

The compilation repair passed root typecheck, build-and-test (including Marked regression tests), Documentation Pages, SAP Qualification and DevSecOps, including SAST; standalone lockfile qualification also passed. CI run 49483122770 failed only in browser-identity acceptance (job 152331262536): the stale-MFA scenario timed out waiting for the sign-in link after an unmatched GET returned 503 while the previously authenticated console continued polling projects. The prior passing run also contained unmatched 503s, so the specific source of the 503 cannot be established from the available logs alone. The test reused a live page and cleared cookies while asynchronous session renewal could set them again. Isolate the three independent identity scenarios in new browser contexts, close the old context before opening a new one, assert the fresh auth status and document response before interacting, and retain all signed-token, CSRF, scope, fresh-MFA and stale-MFA assertions. No timeout increase, test skip, retry, or production security change. Verify the browser suite and all required workflows on the new head.

## Head 07d4de7: source preservation qualification

CI run 49491838407, DevSecOps, Documentation Pages and lockfile qualification passed. SAP run 49491838305 passed generated templates but stopped at source preservation because the browser-identity verification fixture changed without a corresponding exact adaptation record. The original fixture's Git blob 95bfb4680528d9a737366a44212dba23d008c1b3 (10885 bytes) matches main's comparison base, the historical snapshot and the original SAP copy. Synchronize the adapted verification fixture into its SAP destination and register exact adapted blob bf2da30542bdf091a86e5ac887b884809bc6ef12 (11456 bytes), retaining the original snapshot and unchanged source import and disposition records. The existing preservation and byte-integrity checks remain unchanged. All five workflows must qualify the new head; Mongo and SAP application checks were not reached on the failed run.
