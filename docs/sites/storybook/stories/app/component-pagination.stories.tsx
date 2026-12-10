import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Pagination } from '@saplings/murph-appui';
const meta = { title: 'Components/Navigation/Pagination', component: Pagination, tags: ['autodocs'] } satisfies Meta<typeof Pagination>;
export default meta;
export const Example: StoryObj = { render: function Example() { const [page,setPage]=useState(1);return <Pagination page={page} pageCount={5} onChange={setPage}/>; } };
