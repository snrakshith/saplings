import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageHeader } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/PageHeader',
  component: PageHeader,
  parameters: { docs: { description: { component: 'Consistent screen heading and supporting description.' } } },
} satisfies Meta<typeof PageHeader>;
export default meta;

export const Example: StoryObj = {
  render: () => (
    <PageHeader title="Workspace" description="Review your daily tasks." />
  ),
};
