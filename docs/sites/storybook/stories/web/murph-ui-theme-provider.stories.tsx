import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button, MurphUIThemeProvider } from '@saplings/murphi-ui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Theme/MurphUIThemeProvider',
  component: MurphUIThemeProvider,
  parameters: {
    docs: {
      description: {
        component:
          'Compatibility alias for MurphiThemeProvider. It supplies the same theme and accepts the same props.',
      },
    },
  },
} satisfies Meta<typeof MurphUIThemeProvider>;
export default meta;

export const Example: StoryObj = {
  render: function Example() {
    return (
      <MurphUIThemeProvider defaultMode="light">
        <Button variant="outlined">Themed action</Button>
      </MurphUIThemeProvider>
    );
  },
};
