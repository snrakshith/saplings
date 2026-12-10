import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PinInput } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/PinInput', component: PinInput, tags: ['autodocs'] } satisfies Meta<typeof PinInput>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState('');return <PinInput value={value} onChange={setValue}/>; } };
