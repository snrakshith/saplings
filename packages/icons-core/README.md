# @saplings/icons-core

The shared geometry for 600 open-source Lucide icons. Most applications should use
[`@saplings/icons-web`](https://www.npmjs.com/package/@saplings/icons-web) or
[`@saplings/icons-native`](https://www.npmjs.com/package/@saplings/icons-native)
instead of rendering these definitions themselves. The same definitions are used
by both packages, so the icons stay visually consistent.

```sh
pnpm add @saplings/icons-core
```

```ts
import houseNodes from '@saplings/icons-core/icons/house';
// Each entry is [SVG element name, SVG attributes] in a 24 × 24 viewBox.
console.log(houseNodes);
```

See [ICONS.md](https://github.com/snrakshith/saplings/blob/main/packages/icons-core/ICONS.md) for the full list. Import individual icon paths to keep
bundles small. The root export is convenient for tooling but exposes all definitions.
The artwork comes from Lucide 1.84.0; see [LUCIDE-LICENSE](./LUCIDE-LICENSE) for
its ISC license and the applicable Feather MIT attribution.
