import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { DateRangePicker } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/DateRangePicker', component: DateRangePicker, tags: ['autodocs'] } satisfies Meta<typeof DateRangePicker>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState({start:'2026-12-01',end:'2026-12-10'});return <DateRangePicker value={value} onChange={setValue}/>; } };
