# Theming guide

```tsx
import { MurphiThemeProvider, Button } from '@saplings/murphi-ui';
<MurphiThemeProvider defaultMode="dark" overrides={{ primary:'#2563eb', density:'compact', radius:8 }}><Button>Continue</Button></MurphiThemeProvider>
```

Use `useTheme()` inside the provider to read mode and tokens, and toggle mode. Native uses MurphAppThemeProvider with system preference support. Keep overrides validated, avoid raw hardcoded surfaces, measure contrast and test both modes. Adapted from [Xlox color integration](https://github.com/snrakshith/saplings/tree/128185458813f6264cc7ba6d14b0de5fde41d862/packages/xlox-ui/COLOR_INTEGRATION_GUIDE.md).
