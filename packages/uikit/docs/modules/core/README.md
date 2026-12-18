# @saplings/uikit/core

Share theme tokens, spacing, typography, and responsive decisions across web and React Native.

## Install

```bash
npm install @saplings/uikit
```

## Quick start

```ts
import { createTheme, getSemanticColors, spacingPx } from '@saplings/uikit/core';

const theme = createTheme('dark', { primary: '#2563eb', density: 'compact' });
const colors = getSemanticColors(theme);
console.log({ surface: colors.surface, padding: spacingPx(2, 'compact') });
```

## API and integration

- `createTheme(mode, options?)` creates a theme. `getSemanticColors(theme)` resolves semantic surface, text, and accent colors.
- `spacingPx` and `toNativeTypography` return numeric styles for native apps. Use responsive helpers and `cssVariables` in web renderers.
- Use semantic tokens in components so palette and density changes apply consistently. The core subpath does not import React or rendering libraries.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/ui-platforms/TECHNICAL_SPECIFICATION.md) for configuration and operational details.

## Create a shared theme

1. Define palette and density at the application boundary and resolve semantic colors for text, surfaces and actions. Use the same token conventions on web and native.
2. Choose web CSS variables or native numeric typography and spacing at the renderer boundary. Keep platform-specific styles out of shared token definitions.
3. Test light/dark themes, compact spacing, contrast and layout at multiple viewport sizes. Verify actual web and native rendering separately.

## Text contrast

`relativeLuminance`, `contrastRatio` and `textContrast` calculate WCAG sRGB contrast for opaque `#RRGGBB` colors. Results include normal/large AA and normal AAA thresholds. Alpha compositing, gradients and whole-page accessibility require separate review.

## Theme studio tokens

`createTheme` supports bounded font scaling, compact density and reading direction. `themeTokenSnapshot` exports a serializable theme contract, including typography and spacing. `toNativeTypography` accepts an optional theme. Previewing or exporting does not deploy a theme.

## Icon geometry

The [shared icon geometry guide](./icons/README.md) covers the 600 definitions, typed catalog and individual imports. The core token entry does not load the icon catalog.
