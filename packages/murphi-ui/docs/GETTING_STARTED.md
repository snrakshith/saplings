# Getting started

Install `@saplings/murphi-ui` and supply React/React DOM 18.3 or 19. In this repository run `pnpm install --frozen-lockfile` then `pnpm run build:murphi-ui`.

```tsx
import { MurphiThemeProvider, Grid, Button, Input } from '@saplings/murphi-ui';
export function App() {
  return <MurphiThemeProvider><Grid columns={{ xs: 1, md: 2 }}><Input label="Project"/><Button type="button">Save</Button></Grid></MurphiThemeProvider>;
}
```

Use the root or /components public entry points; /core exposes shared tokens. See [architecture](ARCHITECTURE.md) and [component catalog](COMPONENT_CATALOG.md). Adapted from [Xlox intro](https://github.com/snrakshith/saplings/tree/128185458813f6264cc7ba6d14b0de5fde41d862/packages/xlox-ui/prd/intro.md); legacy plop commands and unpublished package names are not carried forward.
