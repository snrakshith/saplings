# Architecture

Murphi renders React DOM with Emotion and consumes `@saplings/ui-core`; Murph App UI renders React Native and shares the same token source. Application state, data fetching and validation belong to UIKit or the host. Use icons-web/icons-native and data-grid for specialized capabilities rather than copying them.

```mermaid
flowchart TD
  A[Application] --> W[Murphi UI web]
  B[Native application] --> N[Murph App UI]
  W --> C[UI Core tokens]
  N --> C
  S[Central Storybook] --> W
  S --> N
```

Runtime code lives under src/components, src/theme, src/core, src/hooks and src/lib. Keep component directories independently exported; tests are outside runtime src. Native implementations group related primitives and expose new components through components/expansion. Neither platform should import the other.
