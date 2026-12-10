import type { Meta, StoryObj } from '@storybook/react-vite';
import { Text } from '@saplings/murphi-ui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Typography/Text',
  component: Text,
} satisfies Meta<typeof Text>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Text>Project description</Text>),
};
