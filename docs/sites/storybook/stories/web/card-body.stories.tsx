import type { Meta, StoryObj } from '@storybook/react-vite';
import { CardBody, Card } from '@saplings/murphi-ui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Layout/CardBody',
  component: CardBody,
} satisfies Meta<typeof CardBody>;
export default meta;

export const Example: StoryObj = {
  render: () => (<Card><CardBody>Body</CardBody></Card>),
};
