import type { Meta, StoryObj } from '@storybook/react-vite';
import { HStack, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/HStack',
  component: HStack,
} satisfies Meta<typeof HStack>;
export default meta;

export const Example: StoryObj = {
  render: () => (<HStack><Typography>One</Typography><Typography>Two</Typography></HStack>),
};
