import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardFooter, Card } from '@saplings/murphi-ui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardFooter',
  component: CardFooter,
} satisfies Meta<typeof CardFooter>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardFooter>Footer</CardFooter></Card>),
};
