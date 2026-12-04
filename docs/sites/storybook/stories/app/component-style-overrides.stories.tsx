import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button, Card, Input, MurphAppThemeProvider, Stack } from '@saplings/murph-appui';

const meta = {
  title: 'Foundations/Native style overrides',
  tags: ['autodocs'],
} satisfies Meta;
export default meta;

export const Example: StoryObj = {
  render: () => (
    <MurphAppThemeProvider
      overrides={{ primary: '#166534', radius: 12 }}
      componentStyles={{ button: { root: { borderRadius: 16 }, label: { fontWeight: '700' } } }}
    >
      <Card style={{ padding: 20 }}>
        <Stack gap={2}>
          <Input label="Name" labelStyle={{ fontWeight: '700' }} />
          <Button labelStyle={{ fontSize: 18 }}>Save</Button>
        </Stack>
      </Card>
    </MurphAppThemeProvider>
  ),
};
