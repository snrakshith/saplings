# @saplings/murph-appui

Build React Native screens with Murphi components and shared design tokens. Provide React 19.3 and React Native 0.88–0.89 in the host application.

## Install

```bash
npm install @saplings/murph-appui
```

## Quick start

```tsx
import { Button, MurphAppThemeProvider, Stack, Typography } from '@saplings/murph-appui';

export default function App() {
  return (
    <MurphAppThemeProvider defaultMode="system">
      <Stack gap={2} padding={2}>
        <Typography variant="h5">Projects</Typography>
        <Button onPress={() => {}}>Continue</Button>
      </Stack>
    </MurphAppThemeProvider>
  );
}
```

## API and integration

- Wrap the root in `MurphAppThemeProvider`. Import components from the root or `/components` and theme APIs from `/core`.
- Components include layout, typography, inputs, buttons, feedback, dialogs, navigation, lists, and tables. Use React Native's virtualized list primitives for large datasets.
- Verify accessibility, keyboard handling, and overlay behavior on Android and iOS. See the package attribution and platform coverage notes.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/ui-platforms/README.md) for configuration and operational details.

## Build and verify a native screen

1. Wrap the native root in MurphAppThemeProvider and compose Stack, Typography and Button around app state. Use native navigation and virtualized lists for larger screens.
2. Use shared UI tokens but do not assume web props or browser behavior apply to native. Verify platform peers and native toolchain compatibility.
3. Explore the [native component Storybook](https://snrakshith.github.io/saplings/storybook/app/) for browser-rendered examples. Test actual iOS and Android devices, accessibility, keyboard, safe areas and overlays.

## Native application pages

Compose PageHeader, SettingsRow, MetricCard and EmptyState with Card, Input, Button and Stack. Use the controlled mode prop on MurphAppThemeProvider when the application's theme preference is stored outside the provider. The mobile-saas template consumes these components directly.

## Style overrides

Pass design overrides and typed componentStyles to MurphAppThemeProvider for global customization. Box, Card and Typography expose root styles. Button exposes root style and labelStyle; Input exposes containerStyle, input style, labelStyle and helperTextStyle. Explicit instance styles take precedence over global slots. Disabled button opacity is enforced after overrides. Keep screen and business-component StyleSheet modules in the consuming app.

## Expansion

See [native component parity](./docs/COMPONENT_PARITY.md) for component additions and host/device limitations.
