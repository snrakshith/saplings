import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardActions, Card, Button } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardActions',
  component: CardActions,
} satisfies Meta<typeof CardActions>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardActions><Button>Save</Button></CardActions></Card>),
};
