import type { Meta, StoryObj } from '@storybook/react-vite';
import { SettingsRow } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/SettingsRow',
  component: SettingsRow,
  parameters: { docs: { description: { component: 'Accessible navigation row for settings and grouped actions.' } } },
} satisfies Meta<typeof SettingsRow>;
export default meta;

export const Example: StoryObj = {
  render: () => (
    <SettingsRow title="Appearance" description="System theme" onPress={() => {}} />
  ),
};
