# @saplings/icons-native

600 React Native icons using the same artwork as `@saplings/icons-web`. Requires
React, React Native, and `react-native-svg` 15. Install and link the peer according
to your React Native or Expo application's setup; iOS may need `pod install`.

```sh
pnpm add @saplings/icons-native react-native-svg
```

```tsx
import { House } from '@saplings/icons-native';
import { Search } from '@saplings/icons-native/icons/search';

export function Header() {
  return <><House size={24} color="#315efb" accessibilityLabel="Home" /><Search size={20} /></>;
}
```

Icons use a 24 × 24 viewBox, a default size of 24, `currentColor`, and a stroke
width of 2. Unlabeled icons are decorative by default. Supply `title` or
`accessibilityLabel` for a meaningful standalone icon; the underlying Svg props
and ref are forwarded. Set `color` explicitly if your environment does not
inherit `currentColor`. See the [complete icon list](https://github.com/snrakshith/saplings/blob/main/packages/uikit/docs/modules/core/icons/ICONS.md).

The artwork is from Lucide 1.84.0. Its ISC license and Feather attribution are in
[LUCIDE-LICENSE](./LUCIDE-LICENSE). Test icon rendering and accessibility on real
iOS and Android devices as part of your application release.

## Use icons in native controls

1. Install the compatible react-native-svg peer and complete platform setup in the consuming app. Use explicit icon size and color to align with native theme tokens.
2. Label standalone meaningful icons and give touchable controls accessible names and suitable touch targets. Decorative icons should not duplicate spoken labels.
3. Verify rendering on both iOS and Android, including small screens, high contrast and accessibility settings.
