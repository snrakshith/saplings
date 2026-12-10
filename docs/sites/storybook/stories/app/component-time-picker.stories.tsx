import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { TimePicker } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/TimePicker', component: TimePicker, tags: ['autodocs'] } satisfies Meta<typeof TimePicker>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState('10:00');return <TimePicker label="Time" value={value} onChange={setValue}/>; } };
