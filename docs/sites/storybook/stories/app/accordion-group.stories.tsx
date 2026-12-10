import type { Meta, StoryObj } from '@storybook/react-vite';
import { AccordionGroup, Typography } from '@saplings/murph-appui';

const meta = {
  tags: ['autodocs'],
  title: 'Components/Disclosure/AccordionGroup',
  component: AccordionGroup,
} satisfies Meta<typeof AccordionGroup>;
export default meta;

export const Example: StoryObj = {
  render: () => (<AccordionGroup items={[{ id: 'one', title: 'One', content: <Typography>Details</Typography> }]} />),
};
