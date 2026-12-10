import type { Meta, StoryObj } from '@storybook/react-vite';
import { SidebarGroup, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Navigation/SidebarGroup',
  component: SidebarGroup,
} satisfies Meta<typeof SidebarGroup>;
export default meta;

export const Example: StoryObj = {
  render: () => (<SidebarGroup label="Workspace"><Typography>Projects</Typography></SidebarGroup>),
};
