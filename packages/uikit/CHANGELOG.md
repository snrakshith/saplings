# Changelog

## Unreleased

- Consolidate shared icon geometry, types, build tooling and documentation into the UIKit core icons module.

## 0.3.0

### Minor Changes

- b3dd13b: Add reusable authorization-code and managed credential helpers, conflict-aware entitlement updates, flat translation catalog auditing, WCAG contrast calculations, a restricted canonical MCP tool runner and shared console management contracts. The developer console consumes these capabilities without duplicating domain logic.
- 6ef5300: Consolidate the former UI core and search workspaces into UIKit core and Utils search. Use the new subpath exports; the standalone package names are removed. Preserve the existing core and search implementations and share debounce/throttle from Utils without a cyclic dependency.
- 3fcb7c2: Move the shared 600-icon geometry catalog into UIKit core. Custom renderers now import from `@saplings/uikit/core/icons` or `@saplings/uikit/core/icons/<slug>`. The standalone geometry package is removed; web and native component entry points remain unchanged.

### Patch Changes

- Updated dependencies [b3dd13b]
- Updated dependencies [5d75ead]
- Updated dependencies [6ef5300]
- Updated dependencies [990f31a]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [13b02bd]
- Updated dependencies [b3dd13b]
- Updated dependencies [b3dd13b]
- Updated dependencies [1281854]
  - @saplings/sdk@0.20.0
  - @saplings/types@1.1.0
  - @saplings/utils@0.20.0

## 0.2.0 — unified toolkit
- Integrate all original foundation-validation and es-toolkit-expanded modules into one distributable package.
- Preserve React entry points; add validation, utility subpaths and an isolated Node-only server entry.
- Consolidate tests, examples, original documentation, license and historical configuration.
- Fix readonly path narrowing for shared utilities; preserve runtime behavior.

## 0.1.0 — initial MVP
- Initial hook collection.
- Minimal external-store state manager.
- Query cache, request deduplication, retries, invalidation/removal, mutations.
- API docs, architecture notes, test plan, and roadmap.
