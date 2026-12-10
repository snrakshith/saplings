# Testing guide

Run `pnpm run build:ui`, `pnpm run ui:verify`, `pnpm exec vitest run --config vitest.config.mts tests/ui014.test.mjs tests/ui014-native.test.mjs tests/murphi-components.test.mjs`, then both Storybook builds. Tests must check exports, SSR, form linkage, loading state, controlled values and accessibility. Browser tests should exercise focus and interactions; native tests should exercise gestures, OS picker integration, screen readers and back handling. The 80% component coverage goal is a target only, not a measured result. No runtime verification is asserted by this change.
