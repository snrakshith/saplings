import type { Meta, StoryObj } from '@storybook/react-vite';
import { Code } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Typography/Code',
  component: Code,
} satisfies Meta<typeof Code>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Code>const ready = true;</Code>),
};
