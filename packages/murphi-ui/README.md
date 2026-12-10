# @saplings/murphi-ui

Compose React web screens with the Murphi theme and responsive components. The host supplies React and React DOM 18.3 or 19.

## Install

```bash
npm install @saplings/murphi-ui
```

## Quick start

```tsx
import { Button, Card, MurphiThemeProvider, Typography } from '@saplings/murphi-ui';

export function ProjectCard() {
  return (
    <MurphiThemeProvider>
      <Card>
        <Typography variant="h5">Projects</Typography>
        <Button onClick={() => {}}>Continue</Button>
      </Card>
    </MurphiThemeProvider>
  );
}
```

## API and integration

- Add `MurphiThemeProvider` once around your component tree. Import from the root, `/components`, or `/core`.
- Use layout, form, overlay, navigation, and feedback components with your app state and accessible labels.
- Web styles use Emotion. For an SSR framework, integrate its Emotion SSR setup and verify styling after hydration. See this package's attribution and the UI platform guide.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/ui-platforms/README.md) for configuration and operational details.

## Build and verify a web screen

1. Wrap the app once in MurphiThemeProvider and compose layout, typography, form controls and feedback around application state. Give controls accessible names and meaningful disabled/loading states.
2. Use semantic tokens rather than hardcoded colors; configure Emotion SSR in server-rendered apps. Keep data fetching and authorization outside presentation components.
3. Explore the [web Storybook](https://snrakshith.github.io/saplings/storybook/web/) for component examples. Verify keyboard navigation, focus restoration, hydration and responsive layouts in the consuming app.

## Hands-on tutorials

- [React dashboard tutorial](https://snrakshith.github.io/saplings/guides/frontend-dashboard/)

## Package documentation

- [GETTING STARTED](./docs/GETTING_STARTED.md)
- [ARCHITECTURE](./docs/ARCHITECTURE.md)
- [PRODUCT SPECIFICATION](./docs/PRODUCT_SPECIFICATION.md)
- [COMPONENT CATALOG](./docs/COMPONENT_CATALOG.md)
- [COMPONENT SPECIFICATION](./docs/COMPONENT_SPECIFICATION.md)
- [COMPONENT GAP ANALYSIS](./docs/COMPONENT_GAP_ANALYSIS.md)
- [IMPLEMENTATION ROADMAP](./docs/IMPLEMENTATION_ROADMAP.md)
- [DESIGN TOKENS](./docs/DESIGN_TOKENS.md)
- [COLOR SYSTEM](./docs/COLOR_SYSTEM.md)
- [THEMING GUIDE](./docs/THEMING_GUIDE.md)
- [ICON INTEGRATION](./docs/ICON_INTEGRATION.md)
- [PLAYGROUND GUIDE](./docs/PLAYGROUND_GUIDE.md)
- [ACCESSIBILITY GUIDE](./docs/ACCESSIBILITY_GUIDE.md)
- [COMPONENT DEVELOPMENT GUIDE](./docs/COMPONENT_DEVELOPMENT_GUIDE.md)
- [TESTING GUIDE](./docs/TESTING_GUIDE.md)
- [SSR INTEGRATION GUIDE](./docs/SSR_INTEGRATION_GUIDE.md)
- [CONTRIBUTING](./docs/CONTRIBUTING.md)

See the [component expansion tracker](./docs/IMPLEMENTATION_ROADMAP.md) for pending verification.
