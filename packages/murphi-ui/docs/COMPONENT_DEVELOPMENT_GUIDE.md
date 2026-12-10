# Component development guide

Create src/components/Name/Name.tsx and index.ts; add a named barrel export. Type props, preserve old defaults and callbacks, compose existing components and use UI Core tokens. Avoid platform-specific imports in shared code. Add a native implementation under src/components/expansion or existing related module, and stories in both central targets. Add tests for default, controlled, disabled, invalid and boundary states. Avoid new dependencies if an existing Saplings package solves the need.
