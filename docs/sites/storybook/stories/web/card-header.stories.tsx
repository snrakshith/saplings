import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardHeader, Card } from '@saplings/murphi-ui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardHeader',
  component: CardHeader,
} satisfies Meta<typeof CardHeader>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardHeader>Header</CardHeader></Card>),
};
