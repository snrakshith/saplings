# @saplings/icons-web

600 tree-shakeable React SVG icons, generated from the same definitions as
`@saplings/icons-native`. Requires React 18.3 or 19.

```sh
pnpm add @saplings/icons-web react
```

```tsx
import { House, Search } from '@saplings/icons-web';
// Or use an explicit entry point for an individual icon:
import { CircleCheck } from '@saplings/icons-web/icons/circle-check';

export function Navigation() {
  return <nav aria-label="Main"><a href="/"><House aria-label="Home" size={20} /></a><Search aria-hidden="true" /><CircleCheck color="green" strokeWidth={1.5} title="Complete" /></nav>;
}
```

Icons default to 24px, `currentColor`, a 2px stroke, and decorative
`aria-hidden`. Give a meaningful standalone icon `aria-label`, `aria-labelledby`,
or `title`. Icons inside a labeled button should usually stay decorative.
Standard SVG props and refs are forwarded. See the
[complete icon list](https://github.com/snrakshith/saplings/blob/main/packages/uikit/docs/modules/core/icons/ICONS.md). Individual subpath imports avoid
loading the full barrel in tools without tree shaking.

The artwork is from Lucide 1.84.0. Its ISC license and Feather attribution are in
[LUCIDE-LICENSE](./LUCIDE-LICENSE).

## Use icons in web controls

1. Import only needed icons, using a per-icon entry point when bundle tooling does not tree-shake the root. Set size and color consistently with the host theme.
2. Keep decorative icons hidden from assistive technology; label the surrounding button or link. Provide a label for a meaningful standalone icon.
3. Test SVG rendering, high contrast, focusable parent controls and bundle size.
