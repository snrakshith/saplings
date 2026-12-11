import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardBody, Card, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardBody',
  component: CardBody,
} satisfies Meta<typeof CardBody>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardBody><Typography>Body</Typography></CardBody></Card>),
};
