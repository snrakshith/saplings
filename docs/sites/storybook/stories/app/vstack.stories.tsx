import type { Meta, StoryObj } from '@storybook/react-vite';
import { VStack, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/VStack',
  component: VStack,
} satisfies Meta<typeof VStack>;
export default meta;

export const Example: StoryObj = {
  render: () => (<VStack><Typography>One</Typography><Typography>Two</Typography></VStack>),
};
