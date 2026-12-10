import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { DatePicker } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/DatePicker', component: DatePicker, tags: ['autodocs'] } satisfies Meta<typeof DatePicker>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState('2026-12-10');return <DatePicker label="Date" value={value} onChange={setValue}/>; } };
