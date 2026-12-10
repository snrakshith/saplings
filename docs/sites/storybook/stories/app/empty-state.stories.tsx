import type { Meta, StoryObj } from '@storybook/react-vite';
import { EmptyState } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/EmptyState',
  component: EmptyState,
  parameters: { docs: { description: { component: 'Reusable empty state with an optional action.' } } },
} satisfies Meta<typeof EmptyState>;
export default meta;

export const Example: StoryObj = {
  render: () => (
    <EmptyState title="No tasks" description="Create a task to get started." action={{ label: 'Create task', onPress: () => {} }} />
  ),
};

export const ProjectAction: StoryObj = { render: function Example() { return <EmptyState title="No projects" description="Create your first project." action={{label:'Create',onPress:()=>{}}}/>; } };
