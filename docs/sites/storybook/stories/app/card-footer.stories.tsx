import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardFooter, Card, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardFooter',
  component: CardFooter,
} satisfies Meta<typeof CardFooter>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardFooter><Typography>Footer</Typography></CardFooter></Card>),
};
