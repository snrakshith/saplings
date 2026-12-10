import type { Meta, StoryObj } from '@storybook/react-vite';
import { Heading } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Typography/Heading',
  component: Heading,
} satisfies Meta<typeof Heading>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Heading level={2}>Project heading</Heading>),
};
