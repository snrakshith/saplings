import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { MultiSelect } from '@saplings/murph-appui';
const meta = { title: 'Components/Forms/MultiSelect', component: MultiSelect, tags: ['autodocs'] } satisfies Meta<typeof MultiSelect>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [value,setValue]=useState<string[]>([]);return <MultiSelect label="Teams" options={[{value:'a',label:'Alpha'},{value:'b',label:'Beta'}]} value={value} onChange={setValue}/>; } };
