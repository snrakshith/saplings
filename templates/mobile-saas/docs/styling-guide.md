# Customize the native application

Edit src/theme/styles.ts for application-wide design tokens and primitive slot styles.
The theme provider applies defaults first, global component styles second and instance
style props last. A consuming screen never needs to edit a dependency's source or node_modules.

- screens/home/styles.ts: local dashboard layout and navigation surface.
- screens/tasks/styles.ts: form layout and input instance overrides.
- screens/settings/styles.ts: settings surface and close button.
- components/task-card/styles.ts: business-specific task card styling.

Use React Native StyleSheet for local styles; preserve accessible labels and touch targets.
Button accepts style for its pressable root and labelStyle for internal text. Input accepts
containerStyle, style, labelStyle and helperTextStyle. Card, Box and Typography accept style.
Global slots are typed as NativeComponentStyles, passed through componentStyles on
MurphAppThemeProvider. Brand colors, radius, density and direction are design overrides.
Use the active theme for color-dependent styles and test light/dark contrast on devices.
