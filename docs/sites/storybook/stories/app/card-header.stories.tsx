import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardHeader, Card, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardHeader',
  component: CardHeader,
} satisfies Meta<typeof CardHeader>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardHeader><Typography>Header</Typography></CardHeader></Card>),
};
