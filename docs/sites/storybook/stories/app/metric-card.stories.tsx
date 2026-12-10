import type { Meta, StoryObj } from '@storybook/react-vite';
import { MetricCard } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/MetricCard',
  component: MetricCard,
  parameters: { docs: { description: { component: 'Compact summary card for native dashboards.' } } },
} satisfies Meta<typeof MetricCard>;
export default meta;

export const Example: StoryObj = {
  render: () => (
    <MetricCard label="Open tasks" value={12} detail="This week" />
  ),
};
