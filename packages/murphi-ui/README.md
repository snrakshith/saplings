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
