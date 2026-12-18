# @saplings/uikit/core/icons

The shared geometry for 600 open-source Lucide icons. Most applications should use
[`@saplings/icons-web`](https://www.npmjs.com/package/@saplings/icons-web) or
[`@saplings/icons-native`](https://www.npmjs.com/package/@saplings/icons-native)
instead of rendering these definitions themselves. The same definitions are used
by both packages, so the icons stay visually consistent.

```sh
pnpm add @saplings/uikit
```

```ts
import houseNodes from '@saplings/uikit/core/icons/house';
// Each entry is [SVG element name, SVG attributes] in a 24 × 24 viewBox.
console.log(houseNodes);
```

For tooling, import named definitions and their type from the catalog:

```ts
import { House, type IconNode } from '@saplings/uikit/core/icons';
const nodes: readonly IconNode[] = House;
```

See [ICONS.md](https://github.com/snrakshith/saplings/blob/main/packages/uikit/docs/modules/core/icons/ICONS.md) for the full list. Import individual icon paths to keep
bundles small. The catalog export is convenient for tooling but exposes all definitions.
The artwork comes from Lucide 1.84.0; see [LUCIDE-LICENSE](./LUCIDE-LICENSE) for
its ISC license and the applicable Feather MIT attribution.

## Use geometry in a custom renderer

1. Import individual icon definitions for small bundles and render their SVG geometry in a 24 by 24 viewBox. Use the platform-specific libraries unless you are writing a renderer or tooling.
2. Preserve the shared stroke geometry, license attribution and consistent sizing. Give meaningful rendered icons an accessible label when appropriate.
3. Test the renderer on representative path and shape definitions and verify generated assets against the icon inventory.

## Build and verify

Run `pnpm run build:icons`, `pnpm run test:icons` and `pnpm run typecheck:icons` at the repository root. UIKit's normal build emits the same geometry exports without building the web or native renderers. The checked-in catalog is the single source of truth.

Read the [product specification](PRODUCT_SPECIFICATION.md), [technical specification](TECHNICAL_SPECIFICATION.md) and [engineering backlog](GAPS_AND_IMPROVEMENTS.md).
