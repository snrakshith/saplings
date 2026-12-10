import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { NumberInput } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/NumberInput', component: NumberInput, tags: ['autodocs'] } satisfies Meta<typeof NumberInput>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState<number|null>(2);return <NumberInput label="Quantity" value={value} onChange={setValue} min={0} max={10}/>; } };
